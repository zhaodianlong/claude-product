import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import 'dotenv/config'
import jwt from 'jsonwebtoken'
import { hashSync } from 'bcryptjs'
import { loadConfig } from '../src/config/env.js'
import { createPool } from '../src/db/pool.js'
import { createApp } from '../src/app.js'

const baseConfig = loadConfig(process.env)

// 测试自己创建并清理临时账号，不依赖演示数据
const testAccount = `__test_${Date.now().toString(36)}`
const testPassword = 'Test-password-123!'

let pool
let server
let baseUrl
let testUserId

async function listen(app) {
  const instance = app.listen(0, '127.0.0.1')
  await once(instance, 'listening')
  const address = instance.address()
  return {
    server: instance,
    url: `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`,
  }
}

async function closeServer(instance) {
  instance.closeAllConnections?.()
  await new Promise((resolve) => instance.close(resolve))
}

async function request(url, { method = 'GET', body, headers = {} } = {}) {
  const requestHeaders = { ...headers }
  const init = { method, headers: requestHeaders }

  if (body !== undefined) {
    if (typeof body === 'string') {
      init.body = body
      if (!requestHeaders['Content-Type']) requestHeaders['Content-Type'] = 'application/json'
    } else {
      init.body = JSON.stringify(body)
      requestHeaders['Content-Type'] = 'application/json'
    }
  }

  const response = await fetch(url, init)
  const text = await response.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { status: response.status, headers: response.headers, body: json, text }
}

function postLogin(account, password, url = baseUrl) {
  return request(`${url}/api/auth/login`, {
    method: 'POST',
    body: { account, password },
  })
}

before(async () => {
  pool = createPool(baseConfig.db)
  await pool.query('SELECT 1')
  const [created] = await pool.execute(
    'INSERT INTO users (account, password_hash) VALUES (?, ?)',
    [testAccount, hashSync(testPassword, 10)],
  )
  testUserId = String(created.insertId)

  const app = createApp({
    config: { ...baseConfig, rateLimit: { ...baseConfig.rateLimit, limit: 100 } },
    pool,
  })
  const started = await listen(app)
  server = started.server
  baseUrl = started.url
})

after(async () => {
  if (server) await closeServer(server)
  if (pool) {
    if (testUserId) {
      await pool.execute('DELETE FROM users WHERE id = ?', [testUserId]).catch(() => {})
    }
    await pool.end()
  }
})

test('配置校验：JWT_SECRET 过短时启动失败', () => {
  assert.throws(
    () => loadConfig({ ...process.env, JWT_SECRET: 'too-short' }),
    /JWT_SECRET/,
  )
})

test('健康检查与不存在的接口', async () => {
  const health = await request(`${baseUrl}/health`)
  assert.equal(health.status, 200)
  assert.deepEqual(health.body, { status: 'ok', database: 'up' })

  const missing = await request(`${baseUrl}/api/not-exist`)
  assert.equal(missing.status, 404)
  assert.equal(missing.body.error.code, 'NOT_FOUND')
})

test('登录请求体校验', async () => {
  for (const body of [
    undefined,
    {},
    { account: testAccount },
    { account: '   ', password: testPassword },
    { account: testAccount, password: '' },
    { account: testAccount, password: 123456 },
    { account: testAccount, password: testPassword, extra: true },
  ]) {
    const res = await request(`${baseUrl}/api/auth/login`, { method: 'POST', body })
    assert.equal(res.status, 400, JSON.stringify(body))
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
  }

  const invalidJson = await request(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    body: `{"account":"${testAccount}",`,
    headers: { 'Content-Type': 'application/json' },
  })
  assert.equal(invalidJson.status, 400)
  assert.equal(invalidJson.body.error.code, 'INVALID_JSON')
})

test('密码错误与账号不存在返回相同的 401 响应', async () => {
  const wrongPassword = await postLogin(testAccount, 'wrong-password')
  const unknownAccount = await postLogin('__no_such_account__', 'whatever-password')

  assert.equal(wrongPassword.status, 401)
  assert.equal(unknownAccount.status, 401)
  assert.deepEqual(wrongPassword.body, {
    error: { code: 'INVALID_CREDENTIALS', message: '账号或密码错误' },
  })
  assert.deepEqual(unknownAccount.body, wrongPassword.body)
})

test('使用正确账号密码登录成功，并获得可用的 Bearer JWT', async () => {
  const res = await postLogin(`  ${testAccount}  `, testPassword)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('cache-control') ?? '', /no-store/)

  const data = res.body.data
  assert.equal(typeof data.token, 'string')
  assert.equal(data.token.split('.').length, 3)
  assert.equal(data.tokenType, 'Bearer')
  assert.equal(data.user.account, testAccount)
  assert.equal(data.user.id, testUserId)
  assert.equal(typeof data.user.id, 'string')

  const expiresAt = Date.parse(data.expiresAt)
  assert.ok(Number.isFinite(expiresAt) && expiresAt > Date.now())

  const payload = jwt.verify(data.token, baseConfig.jwt.secret, {
    algorithms: ['HS256'],
    issuer: baseConfig.jwt.issuer,
    audience: baseConfig.jwt.audience,
  })
  assert.equal(payload.type, 'access')
  assert.equal(payload.sub, data.user.id)
  assert.equal(payload.account, testAccount)

  const me = await request(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${data.token}` },
  })
  assert.equal(me.status, 200)
  assert.equal(me.body.data.user.id, data.user.id)
  assert.equal(me.body.data.user.account, testAccount)
  assert.ok(
    me.body.data.user.lastLoginAt !== null &&
      !Number.isNaN(Date.parse(me.body.data.user.lastLoginAt)),
  )
})

test('/me 对缺失、格式错误、伪造与过期的令牌返回 401', async () => {
  const noToken = await request(`${baseUrl}/api/auth/me`)
  assert.equal(noToken.status, 401)
  assert.equal(noToken.body.error.code, 'UNAUTHORIZED')

  const wrongScheme = await request(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: 'Basic abc' },
  })
  assert.equal(wrongScheme.status, 401)
  assert.equal(wrongScheme.body.error.code, 'UNAUTHORIZED')

  const badToken = await request(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: 'Bearer not.a.jwt' },
  })
  assert.equal(badToken.status, 401)
  assert.equal(badToken.body.error.code, 'UNAUTHORIZED')

  const forged = jwt.sign({ type: 'access', account: 'demo' }, 'another-secret-that-is-long-enough-123456', {
    subject: '1',
    issuer: baseConfig.jwt.issuer,
    audience: baseConfig.jwt.audience,
    expiresIn: '5m',
  })
  const forgedRes = await request(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${forged}` },
  })
  assert.equal(forgedRes.status, 401)

  const expired = jwt.sign(
    { type: 'access', account: 'demo' },
    baseConfig.jwt.secret,
    {
      algorithm: 'HS256',
      subject: '1',
      issuer: baseConfig.jwt.issuer,
      audience: baseConfig.jwt.audience,
      expiresIn: -10,
    },
  )
  const expiredRes = await request(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${expired}` },
  })
  assert.equal(expiredRes.status, 401)
  assert.equal(expiredRes.body.error.code, 'UNAUTHORIZED')
  assert.match(expiredRes.body.error.message, /过期/)
})

test('登录接口按 IP 限流，超过阈值返回 429', async () => {
  const limitedApp = createApp({
    config: {
      ...baseConfig,
      rateLimit: { ...baseConfig.rateLimit, windowMs: 60_000, limit: 2 },
    },
    pool,
  })
  const limited = await listen(limitedApp)
  try {
    const first = await postLogin(testAccount, 'wrong-password', limited.url)
    const second = await postLogin(testAccount, 'wrong-password', limited.url)
    const third = await postLogin(testAccount, 'wrong-password', limited.url)

    assert.equal(first.status, 401)
    assert.equal(second.status, 401)
    assert.equal(third.status, 429)
    assert.equal(third.body.error.code, 'TOO_MANY_REQUESTS')
  } finally {
    await closeServer(limited.server)
  }
})

test('允许配置的前端来源跨域调用登录接口', async () => {
  const allowedOrigin = baseConfig.corsOrigins[0]
  const preflight = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: allowedOrigin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,authorization',
    },
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), allowedOrigin)
  assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /authorization/i)
})
