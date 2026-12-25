import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { loadTestConfig, createFixtureConnection, createFixtures, todayInZone, shiftDate } from './helpers.js'
import { loadConfig } from '../src/config/env.js'
import { createPool } from '../src/db/pool.js'
import { createApp } from '../src/app.js'

loadTestConfig()
const config = loadConfig(process.env)

let fixtureConn
let adminPool
let fixtures
let server
let baseUrl
let superLogin
let analystLogin
let viewerLogin

function assertClose(actual, expected, epsilon = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `期望 ${actual} ≈ ${expected}（误差 ${epsilon}）`,
  )
}

async function request(method, path, options = {}) {
  const { token, body, headers = {} } = options
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  let json = null
  try {
    json = await response.json()
  } catch {
    json = null
  }
  return { status: response.status, body: json, headers: response.headers }
}

async function login(username, password) {
  return request('POST', '/api/admin/auth/login', { body: { username, password } })
}

before(async () => {
  fixtureConn = await createFixtureConnection(config.db)
  await fixtureConn.query("SET time_zone = '+00:00'")
  fixtures = await createFixtures(fixtureConn, config)

  adminPool = createPool(config.db)
  const app = createApp({ config, pool: adminPool })
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`

  superLogin = await login(fixtures.usernames.super, fixtures.password)
  analystLogin = await login(fixtures.usernames.analyst, fixtures.password)
  viewerLogin = await login(fixtures.usernames.viewer, fixtures.password)
  if (superLogin.status !== 200 || analystLogin.status !== 200 || viewerLogin.status !== 200) {
    throw new Error(
      `测试管理员登录失败：super=${superLogin.status} analyst=${analystLogin.status} viewer=${viewerLogin.status}`,
    )
  }
})

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve))
  }
  if (adminPool) await adminPool.end()
  if (fixtures) await fixtures.cleanup()
  if (fixtureConn) await fixtureConn.end()
})

/* ========================================================================== */
describe('认证与会话', () => {
  it('GET /health 返回数据库正常', async () => {
    const res = await request('GET', '/health')
    assert.equal(res.status, 200)
    assert.deepEqual(res.body, { status: 'ok', database: 'up' })
  })

  it('未登录或令牌格式错误访问受保护接口返回 401', async () => {
    const noToken = await request('GET', '/api/admin/dashboard')
    assert.equal(noToken.status, 401)
    assert.equal(noToken.body.error.code, 'UNAUTHORIZED')

    const badScheme = await request('GET', '/api/admin/dashboard', {
      headers: { Authorization: 'Basic abc' },
    })
    assert.equal(badScheme.status, 401)
    assert.equal(badScheme.body.error.code, 'UNAUTHORIZED')

    const fakeToken = await request('GET', '/api/admin/dashboard', { token: 'deadbeef'.repeat(8) })
    assert.equal(fakeToken.status, 401)
    assert.equal(fakeToken.body.error.code, 'UNAUTHORIZED')
  })

  it('登录成功返回 64 位会话令牌、过期时间、完整管理员信息且不含密码哈希', async () => {
    const data = superLogin.body.data
    assert.match(data.token, /^[0-9a-f]{64}$/)
    assert.equal(data.tokenType, 'Bearer')
    assert.ok(Date.parse(data.expiresAt) > Date.now())
    assert.deepEqual(data.admin, {
      id: fixtures.adminIds.super,
      username: fixtures.usernames.super,
      displayName: '测试超管',
      role: { code: 'SUPER_ADMIN', name: '超级管理员' },
    })
    const raw = JSON.stringify(superLogin.body)
    assert.ok(!raw.includes('password_hash'))
    assert.ok(!raw.includes('passwordHash'))
    assert.ok(!raw.includes(fixtures.password))
  })

  it('GET /auth/me 返回当前管理员信息', async () => {
    const res = await request('GET', '/api/admin/auth/me', { token: superLogin.body.data.token })
    assert.equal(res.status, 200)
    assert.equal(res.body.data.admin.username, fixtures.usernames.super)
    assert.equal(res.body.data.admin.displayName, '测试超管')
    assert.equal(res.body.data.admin.role.code, 'SUPER_ADMIN')
  })

  it('错误密码与不存在的账号返回相同的 401 提示', async () => {
    const wrong = await login(fixtures.usernames.analyst, 'WrongPass@12345')
    assert.equal(wrong.status, 401)
    assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS')
    assert.equal(wrong.body.error.message, '用户名或密码错误')

    const unknown = await login(fixtures.usernames.unknown, 'WrongPass@12345')
    assert.equal(unknown.status, 401)
    assert.equal(unknown.body.error.code, 'INVALID_CREDENTIALS')
    assert.equal(unknown.body.error.message, '用户名或密码错误')
  })

  it('登录请求体校验失败返回 400', async () => {
    const missing = await request('POST', '/api/admin/auth/login', { body: { username: 'abc' } })
    assert.equal(missing.status, 400)
    assert.equal(missing.body.error.code, 'VALIDATION_ERROR')

    const blank = await login('   ', 'somepassword')
    assert.equal(blank.status, 400)

    const extra = await request('POST', '/api/admin/auth/login', {
      body: { username: 'abc', password: 'somepassword', role: 'SUPER_ADMIN' },
    })
    assert.equal(extra.status, 400)
  })

  it('禁用账号无法登录（403 ACCOUNT_DISABLED）', async () => {
    const res = await login(fixtures.usernames.disabled, fixtures.password)
    assert.equal(res.status, 403)
    assert.equal(res.body.error.code, 'ACCOUNT_DISABLED')
  })

  it('连续失败达到上限后锁定账号，正确密码也暂时无法登录', async () => {
    const { maxFailures } = config.loginLock
    for (let attempt = 1; attempt <= maxFailures; attempt += 1) {
      const res = await login(fixtures.usernames.lock, 'WrongPass@12345')
      assert.equal(res.status, 401, `第 ${attempt} 次错误密码应返回 401`)
      assert.equal(res.body.error.code, 'INVALID_CREDENTIALS')
    }
    const locked = await login(fixtures.usernames.lock, fixtures.password)
    assert.equal(locked.status, 423)
    assert.equal(locked.body.error.code, 'ACCOUNT_LOCKED')

    const [rows] = await fixtureConn.execute(
      'SELECT locked_until FROM `ledger_admin`.`admin_users` WHERE id = ?',
      [fixtures.adminIds.lock],
    )
    assert.ok(rows[0].locked_until, '锁定账号应写入 locked_until')
    assert.ok(new Date(rows[0].locked_until).getTime() > Date.now())
  })

  it('退出登录后会话立即失效', async () => {
    const fresh = await login(fixtures.usernames.super, fixtures.password)
    assert.equal(fresh.status, 200)
    const token = fresh.body.data.token
    assert.equal((await request('GET', '/api/admin/auth/me', { token })).status, 200)

    const logout = await request('POST', '/api/admin/auth/logout', { token })
    assert.equal(logout.status, 200)
    assert.deepEqual(logout.body.data, { loggedOut: true })

    const afterLogout = await request('GET', '/api/admin/auth/me', { token })
    assert.equal(afterLogout.status, 401)
    assert.equal(afterLogout.body.error.code, 'UNAUTHORIZED')
  })
})

/* ========================================================================== */
describe('总览与统计（只读聚合）', () => {
  const expectedTotalUsers = () => fixtures.baselineTotalUsers + 2

  it('默认时间范围为最近 30 天且趋势数组完整', async () => {
    const res = await request('GET', '/api/admin/dashboard', { token: superLogin.body.data.token })
    assert.equal(res.status, 200)
    const data = res.body.data
    const today = todayInZone(config.timezone)
    assert.equal(data.range.to, today)
    assert.equal(data.range.from, shiftDate(today, -29))
    assert.equal(data.userTrend.length, 30)
    assert.equal(data.expenseTrend.length, 30)
    assert.equal(data.userTrend[29].date, today)
    assert.equal(data.expenseTrend[29].date, today)
    assert.equal(typeof data.metrics.totalUsers, 'number')
    assert.ok(data.metrics.totalUsers >= expectedTotalUsers())
    assert.ok(Array.isArray(data.topCategories))
    assert.ok(Array.isArray(data.recentUsers))
    assert.ok(Array.isArray(data.recentRecords))
    for (const record of data.recentRecords) {
      assert.equal(typeof record.account, 'string')
      assert.ok(!('password_hash' in record))
    }
  })

  it('指定 2001-03 范围时聚合结果与测试数据完全一致', async () => {
    const res = await request(
      'GET',
      '/api/admin/dashboard?from=2001-03-01&to=2001-03-31',
      { token: superLogin.body.data.token },
    )
    assert.equal(res.status, 200)
    const data = res.body.data
    assert.deepEqual(data.range, { from: '2001-03-01', to: '2001-03-31' })

    assert.equal(data.metrics.totalUsers, expectedTotalUsers())
    assert.equal(data.metrics.newUsers, 2)
    assert.equal(data.metrics.activeUsers, 1)
    assert.equal(data.metrics.usersWithRecords, 1)
    assert.equal(data.metrics.totalExpenseCents, 85000)
    assert.equal(data.metrics.recordCount, 4)
    assert.equal(data.metrics.avgPerRecordCents, 21250)
    assert.equal(data.metrics.avgPerUserCents, Math.round(85000 / expectedTotalUsers()))
    assert.equal(data.metrics.avgPerBillingUserCents, 85000)
    assert.deepEqual(data.metrics.maxExpenseDay, { date: '2001-03-07', totalCents: 50000 })

    assert.equal(data.userTrend.length, 31)
    const userCountByDate = Object.fromEntries(data.userTrend.map((item) => [item.date, item.count]))
    assert.equal(userCountByDate['2001-03-02'], 1)
    assert.equal(userCountByDate['2001-03-03'], 1)
    assert.equal(userCountByDate['2001-03-01'], 0)
    assert.equal(data.userTrend.reduce((sum, item) => sum + item.count, 0), 2)

    assert.equal(data.expenseTrend.length, 31)
    assert.equal(data.expenseTrend.reduce((sum, item) => sum + item.totalCents, 0), 85000)
    const expenseByDate = Object.fromEntries(data.expenseTrend.map((item) => [item.date, item]))
    assert.equal(expenseByDate['2001-03-05'].totalCents, 15000)
    assert.equal(expenseByDate['2001-03-05'].count, 2)
    assert.equal(expenseByDate['2001-03-07'].totalCents, 50000)
    assert.equal(expenseByDate['2001-03-07'].count, 1)
    assert.equal(expenseByDate['2001-03-15'].totalCents, 20000)
    assert.equal(expenseByDate['2001-03-15'].count, 1)
    assert.equal(expenseByDate['2001-03-02'].totalCents, 0)

    assert.equal(data.topCategories.length, 3)
    const [food, shopping, transport] = data.topCategories
    assert.equal(food.categoryId, 'c_food')
    assert.equal(food.name, '餐饮')
    assert.equal(food.icon, '🍜')
    assert.equal(food.color, '#DB4241')
    assert.equal(food.totalCents, 62000)
    assert.equal(food.count, 2)
    assertClose(food.percentage, (62000 / 85000) * 100)
    assert.equal(shopping.categoryId, fixtures.customCategoryId)
    assert.equal(shopping.name, '购物')
    assert.equal(shopping.totalCents, 20000)
    assert.equal(shopping.count, 1)
    assertClose(shopping.percentage, (20000 / 85000) * 100)
    assert.equal(transport.categoryId, 'c_transport')
    assert.equal(transport.totalCents, 3000)
    assert.equal(transport.count, 1)
    assertClose(transport.percentage, (3000 / 85000) * 100)

    assert.deepEqual(data.topUsers, [
      { userId: fixtures.userAId, account: fixtures.accountA, totalCents: 85000, count: 4 },
    ])
    assert.ok(data.recentUsers.some((user) => user.id === fixtures.userBId))
    assert.ok(data.recentUsers.some((user) => user.id === fixtures.userAId))
  })

  it('单日范围的汇总、分类占比与趋势正确', async () => {
    const res = await request('GET', '/api/admin/dashboard?from=2001-03-05&to=2001-03-05', {
      token: superLogin.body.data.token,
    })
    assert.equal(res.status, 200)
    const data = res.body.data
    assert.equal(data.metrics.newUsers, 0)
    assert.equal(data.metrics.activeUsers, 0)
    assert.equal(data.metrics.usersWithRecords, 1)
    assert.equal(data.metrics.totalExpenseCents, 15000)
    assert.equal(data.metrics.recordCount, 2)
    assert.equal(data.metrics.avgPerRecordCents, 7500)
    assert.equal(data.metrics.avgPerBillingUserCents, 15000)
    assert.equal(data.metrics.avgPerUserCents, Math.round(15000 / expectedTotalUsers()))
    assert.deepEqual(data.metrics.maxExpenseDay, { date: '2001-03-05', totalCents: 15000 })

    assert.deepEqual(data.userTrend, [{ date: '2001-03-05', count: 0 }])
    assert.deepEqual(data.expenseTrend, [
      { date: '2001-03-05', totalCents: 15000, count: 2 },
    ])
    assert.equal(data.topCategories.length, 2)
    assert.equal(data.topCategories[0].categoryId, 'c_food')
    assert.equal(data.topCategories[0].totalCents, 12000)
    assertClose(data.topCategories[0].percentage, 80)
    assert.equal(data.topCategories[1].categoryId, 'c_transport')
    assert.equal(data.topCategories[1].totalCents, 3000)
    assertClose(data.topCategories[1].percentage, 20)
    assert.deepEqual(data.topUsers, [
      { userId: fixtures.userAId, account: fixtures.accountA, totalCents: 15000, count: 2 },
    ])
  })

  it('无数据范围返回零值、空分类与空排行', async () => {
    const res = await request('GET', '/api/admin/dashboard?from=2001-04-01&to=2001-04-05', {
      token: superLogin.body.data.token,
    })
    assert.equal(res.status, 200)
    const data = res.body.data
    assert.equal(data.metrics.newUsers, 0)
    assert.equal(data.metrics.activeUsers, 0)
    assert.equal(data.metrics.usersWithRecords, 0)
    assert.equal(data.metrics.totalExpenseCents, 0)
    assert.equal(data.metrics.recordCount, 0)
    assert.equal(data.metrics.avgPerRecordCents, 0)
    assert.equal(data.metrics.avgPerBillingUserCents, 0)
    assert.equal(data.metrics.maxExpenseDay, null)
    assert.deepEqual(data.topCategories, [])
    assert.deepEqual(data.topUsers, [])
    assert.equal(data.userTrend.length, 5)
    assert.ok(data.userTrend.every((item) => item.count === 0))
    assert.equal(data.expenseTrend.length, 5)
    assert.ok(data.expenseTrend.every((item) => item.totalCents === 0 && item.count === 0))
  })

  it('非法日期参数返回 400', async () => {
    const reversed = await request('GET', '/api/admin/dashboard?from=2001-03-10&to=2001-03-01', {
      token: superLogin.body.data.token,
    })
    assert.equal(reversed.status, 400)
    assert.equal(reversed.body.error.code, 'VALIDATION_ERROR')

    const badMonth = await request('GET', '/api/admin/dashboard?from=2001-13-01&to=2001-12-31', {
      token: superLogin.body.data.token,
    })
    assert.equal(badMonth.status, 400)

    const impossible = await request('GET', '/api/admin/dashboard?from=2001-02-01&to=2001-02-30', {
      token: superLogin.body.data.token,
    })
    assert.equal(impossible.status, 400)
  })

  it('analytics 与 dashboard 使用同一聚合口径', async () => {
    const query = '?from=2001-03-01&to=2001-03-31'
    const [dashboardRes, analyticsRes] = await Promise.all([
      request('GET', `/api/admin/dashboard${query}`, { token: superLogin.body.data.token }),
      request('GET', `/api/admin/analytics${query}`, { token: analystLogin.body.data.token }),
    ])
    assert.equal(dashboardRes.status, 200)
    assert.equal(analyticsRes.status, 200)
    assert.deepEqual(analyticsRes.body.data, dashboardRes.body.data)
  })

  it('分类使用统计按范围聚合，区分预设与自定义分类', async () => {
    const res = await request('GET', '/api/admin/categories?from=2001-03-01&to=2001-03-31', {
      token: analystLogin.body.data.token,
    })
    assert.equal(res.status, 200)
    const data = res.body.data
    assert.deepEqual(data.range, { from: '2001-03-01', to: '2001-03-31' })
    assert.ok(Array.isArray(data.items) && data.items.length >= 4)
    for (let index = 1; index < data.items.length; index += 1) {
      assert.ok(data.items[index - 1].totalCents >= data.items[index].totalCents, '应按支出金额降序')
    }

    const food = data.items.find((item) => item.categoryId === 'c_food')
    assert.ok(food)
    assert.equal(food.name, '餐饮')
    assert.equal(food.preset, true)
    assert.equal(food.totalCents, 62000)
    assert.equal(food.recordCount, 2)
    assert.equal(food.usedByUsers, 1)
    assert.ok(food.ownerCount >= 1)

    const shopping = data.items.find((item) => item.categoryId === fixtures.customCategoryId)
    assert.ok(shopping)
    assert.equal(shopping.name, '购物')
    assert.equal(shopping.preset, false)
    assert.equal(shopping.totalCents, 20000)
    assert.equal(shopping.recordCount, 1)
    assert.equal(shopping.usedByUsers, 1)
    assert.equal(shopping.ownerCount, 1)

    const transport = data.items.find((item) => item.categoryId === 'c_transport')
    assert.ok(transport)
    assert.equal(transport.totalCents, 3000)
    assert.equal(transport.recordCount, 1)

    const other = data.items.find((item) => item.categoryId === 'c_other')
    assert.ok(other)
    assert.equal(other.totalCents, 0)
    assert.equal(other.recordCount, 0)
    assert.equal(other.usedByUsers, 0)
  })

  it('分类筛选选项所有管理员可读，包含测试分类且无敏感字段', async () => {
    const res = await request('GET', '/api/admin/category-options', {
      token: viewerLogin.body.data.token,
    })
    assert.equal(res.status, 200)
    const items = res.body.data.items
    assert.ok(Array.isArray(items))
    const food = items.find((item) => item.categoryId === 'c_food')
    assert.equal(food.name, '餐饮')
    assert.equal(food.icon, '🍜')
    assert.equal(food.color, '#DB4241')
    assert.equal(food.preset, true)
    assert.ok(food.ownerCount >= 1)
    const custom = items.find((item) => item.categoryId === fixtures.customCategoryId)
    assert.ok(custom)
    assert.equal(custom.name, '购物')
    assert.equal(custom.preset, false)
    assert.ok(!JSON.stringify(res.body).includes('password'))
  })
})

/* ========================================================================== */
describe('用户管理', () => {
  it('用户列表支持账号关键词与完整用户 ID 精确搜索，并正确转义 LIKE 通配符', async () => {
    const byAccount = await request(
      'GET',
      `/api/admin/users?keyword=${encodeURIComponent(fixtures.accountA)}`,
      { token: superLogin.body.data.token },
    )
    assert.equal(byAccount.status, 200)
    assert.equal(byAccount.body.data.total, 1)
    const user = byAccount.body.data.items[0]
    assert.deepEqual(user, {
      id: fixtures.userAId,
      account: fixtures.accountA,
      createdAt: '2001-03-02T02:00:00.000Z',
      updatedAt: '2001-03-06T03:00:00.000Z',
      lastLoginAt: '2001-03-06T03:00:00.000Z',
      recordCount: 5,
      totalCents: 165000,
    })

    const byId = await request('GET', `/api/admin/users?keyword=${fixtures.userBId}`, {
      token: superLogin.body.data.token,
    })
    assert.equal(byId.status, 200)
    assert.equal(byId.body.data.total, 1)
    assert.equal(byId.body.data.items[0].id, fixtures.userBId)
    assert.equal(byId.body.data.items[0].recordCount, 0)
    assert.equal(byId.body.data.items[0].totalCents, 0)
    assert.equal(byId.body.data.items[0].lastLoginAt, null)

    const wildcard = await request('GET', `/api/admin/users?keyword=${encodeURIComponent('%')}`, {
      token: superLogin.body.data.token,
    })
    assert.equal(wildcard.status, 200)
    assert.equal(wildcard.body.data.total, 0)
    assert.deepEqual(wildcard.body.data.items, [])

    const none = await request('GET', '/api/admin/users?keyword=no_such_account_zzz', {
      token: superLogin.body.data.token,
    })
    assert.equal(none.status, 200)
    assert.equal(none.body.data.total, 0)
  })

  it('用户列表支持注册日期筛选、三种排序与分页', async () => {
    const prefix = `at_${fixtures.run}`
    const token = superLogin.body.data.token
    const base = `/api/admin/users?keyword=${encodeURIComponent(prefix)}`

    const created = await request('GET', `${base}&sort=createdAt`, { token })
    assert.equal(created.status, 200)
    assert.deepEqual(
      created.body.data.items.map((item) => item.id),
      [fixtures.userBId, fixtures.userAId],
    )
    assert.equal(created.body.data.total, 2)

    const expense = await request('GET', `${base}&sort=expense`, { token })
    assert.equal(expense.status, 200)
    assert.deepEqual(
      expense.body.data.items.map((item) => item.id),
      [fixtures.userAId, fixtures.userBId],
    )

    const lastLogin = await request('GET', `${base}&sort=lastLoginAt`, { token })
    assert.equal(lastLogin.status, 200)
    assert.deepEqual(
      lastLogin.body.data.items.map((item) => item.id),
      [fixtures.userAId, fixtures.userBId],
    )

    const dayB = await request('GET', `${base}&from=2001-03-03&to=2001-03-03`, { token })
    assert.equal(dayB.status, 200)
    assert.equal(dayB.body.data.total, 1)
    assert.equal(dayB.body.data.items[0].id, fixtures.userBId)

    const dayA = await request('GET', `${base}&from=2001-03-02&to=2001-03-02`, { token })
    assert.equal(dayA.status, 200)
    assert.equal(dayA.body.data.total, 1)
    assert.equal(dayA.body.data.items[0].id, fixtures.userAId)

    const page2 = await request('GET', `${base}&page=2&pageSize=20`, { token })
    assert.equal(page2.status, 200)
    assert.equal(page2.body.data.page, 2)
    assert.equal(page2.body.data.total, 2)
    assert.equal(page2.body.data.totalPages, 1)
    assert.deepEqual(page2.body.data.items, [])

    const oneSided = await request('GET', `${base}&from=2001-03-01`, { token })
    assert.equal(oneSided.status, 400)
    assert.equal(oneSided.body.error.code, 'VALIDATION_ERROR')
  })

  it('用户列表分页参数非法时返回 400', async () => {
    const token = superLogin.body.data.token
    for (const query of ['page=0', 'page=abc', 'pageSize=30', 'pageSize=0']) {
      const res = await request('GET', `/api/admin/users?${query}`, { token })
      assert.equal(res.status, 400, `${query} 应返回 400`)
    }
  })

  it('用户详情返回资料、设置、全部时间汇总、分类构成、月度趋势与最近账单', async () => {
    const res = await request('GET', `/api/admin/users/${fixtures.userAId}`, {
      token: superLogin.body.data.token,
    })
    assert.equal(res.status, 200)
    const data = res.body.data
    assert.deepEqual(data.user, {
      id: fixtures.userAId,
      account: fixtures.accountA,
      createdAt: '2001-03-02T02:00:00.000Z',
      updatedAt: '2001-03-06T03:00:00.000Z',
      lastLoginAt: '2001-03-06T03:00:00.000Z',
    })
    assert.deepEqual(data.settings, {
      lastCategoryId: 'c_food',
      lastCategoryName: '餐饮',
      lastPayment: 'wechat',
      lastBackupAt: '2001-03-10T06:30:00.000Z',
    })
    assert.equal(data.range, null)
    assert.deepEqual(data.summary, {
      totalCents: 165000,
      count: 5,
      firstSpendDate: '2001-01-20',
      lastSpendDate: '2001-03-15',
    })

    assert.equal(data.categories.length, 3)
    assert.deepEqual(
      data.categories.map((item) => [item.categoryId, item.totalCents, item.count]),
      [
        ['c_food', 142000, 3],
        [fixtures.customCategoryId, 20000, 1],
        ['c_transport', 3000, 1],
      ],
    )
    assertClose(data.categories[0].percentage, (142000 / 165000) * 100)
    assertClose(data.categories[1].percentage, (20000 / 165000) * 100)
    assertClose(data.categories[2].percentage, (3000 / 165000) * 100)
    assert.equal(data.categories[0].name, '餐饮')
    assert.equal(data.categories[0].icon, '🍜')
    assert.equal(data.categories[0].color, '#DB4241')

    assert.deepEqual(data.monthlyTrend, [
      { month: '2001-01', totalCents: 80000, count: 1 },
      { month: '2001-03', totalCents: 85000, count: 4 },
    ])
    assert.deepEqual(
      data.recentRecords.map((record) => record.id),
      [
        `r_${fixtures.run}_4`,
        `r_${fixtures.run}_3`,
        `r_${fixtures.run}_2`,
        `r_${fixtures.run}_1`,
        `r_${fixtures.run}_5`,
      ],
    )
    assert.equal(data.recentRecords[0].categoryName, '购物')
    assert.equal(data.recentRecords[0].note, '测试购物')
  })

  it('用户详情支持日期范围过滤汇总与分类，月度趋势仍为全部历史', async () => {
    const res = await request(
      'GET',
      `/api/admin/users/${fixtures.userAId}?from=2001-03-01&to=2001-03-31`,
      { token: superLogin.body.data.token },
    )
    assert.equal(res.status, 200)
    const data = res.body.data
    assert.deepEqual(data.range, { from: '2001-03-01', to: '2001-03-31' })
    assert.deepEqual(data.summary, {
      totalCents: 85000,
      count: 4,
      firstSpendDate: '2001-03-05',
      lastSpendDate: '2001-03-15',
    })
    assert.deepEqual(
      data.categories.map((item) => [item.categoryId, item.totalCents, item.count]),
      [
        ['c_food', 62000, 2],
        [fixtures.customCategoryId, 20000, 1],
        ['c_transport', 3000, 1],
      ],
    )
    assertClose(data.categories[0].percentage, (62000 / 85000) * 100)
    assert.equal(data.monthlyTrend.length, 2)
    assert.equal(data.recentRecords.length, 5)
  })

  it('无账单用户的详情返回零值与空数组', async () => {
    const res = await request('GET', `/api/admin/users/${fixtures.userBId}`, {
      token: superLogin.body.data.token,
    })
    assert.equal(res.status, 200)
    const data = res.body.data
    assert.equal(data.user.account, fixtures.accountB)
    assert.equal(data.user.lastLoginAt, null)
    assert.deepEqual(data.settings, {
      lastCategoryId: null,
      lastCategoryName: null,
      lastPayment: null,
      lastBackupAt: null,
    })
    assert.deepEqual(data.summary, {
      totalCents: 0,
      count: 0,
      firstSpendDate: null,
      lastSpendDate: null,
    })
    assert.deepEqual(data.categories, [])
    assert.deepEqual(data.monthlyTrend, [])
    assert.deepEqual(data.recentRecords, [])
  })

  it('不存在的用户返回 404，非法用户 ID 与范围返回 400', async () => {
    const token = superLogin.body.data.token
    const missing = await request('GET', '/api/admin/users/999999999999', { token })
    assert.equal(missing.status, 404)
    assert.equal(missing.body.error.code, 'NOT_FOUND')

    const badId = await request('GET', '/api/admin/users/abc', { token })
    assert.equal(badId.status, 400)

    const oneSided = await request('GET', `/api/admin/users/${fixtures.userAId}?from=2001-03-01`, {
      token,
    })
    assert.equal(oneSided.status, 400)

    const reversed = await request(
      'GET',
      `/api/admin/users/${fixtures.userAId}?from=2001-03-10&to=2001-03-01`,
      { token },
    )
    assert.equal(reversed.status, 400)
  })
})

/* ========================================================================== */
describe('账单明细（只读）', () => {
  it('按用户筛选并按消费日期、记录时间、创建时间倒序排列', async () => {
    const res = await request('GET', `/api/admin/records?userId=${fixtures.userAId}`, {
      token: superLogin.body.data.token,
    })
    assert.equal(res.status, 200)
    const data = res.body.data
    assert.equal(data.page, 1)
    assert.equal(data.pageSize, 20)
    assert.equal(data.total, 5)
    assert.equal(data.totalPages, 1)
    assert.deepEqual(data.summary, { count: 5, totalCents: 165000 })
    assert.deepEqual(
      data.items.map((item) => item.id),
      [4, 3, 2, 1, 5].map((index) => `r_${fixtures.run}_${index}`),
    )

    const first = data.items[0]
    assert.deepEqual(first, {
      userId: fixtures.userAId,
      account: fixtures.accountA,
      id: `r_${fixtures.run}_4`,
      amount: 20000,
      categoryId: fixtures.customCategoryId,
      categoryName: '购物',
      categoryIcon: '🛍️',
      categoryColor: '#7D5EE0',
      spendDate: '2001-03-15',
      recordTime: '20:00',
      note: '测试购物',
      payment: null,
      createdAt: '2001-03-15T12:05:00.000Z',
      updatedAt: '2001-03-15T12:05:00.000Z',
    })

    const byTime = data.items.find((item) => item.id === `r_${fixtures.run}_1`)
    assert.equal(byTime.recordTime, '12:00')
    assert.equal(byTime.amount, 12000)
    const withPayment = data.items.find((item) => item.id === `r_${fixtures.run}_2`)
    assert.equal(withPayment.payment, 'alipay')
  })

  it('支持按账号、分类、消费日期筛选', async () => {
    const token = superLogin.body.data.token
    const base = `/api/admin/records?userId=${fixtures.userAId}`

    const byAccount = await request(
      'GET',
      `/api/admin/records?account=${encodeURIComponent(`at_${fixtures.run}`)}`,
      { token },
    )
    assert.equal(byAccount.status, 200)
    assert.equal(byAccount.body.data.total, 5)

    const food = await request('GET', `${base}&categoryId=c_food`, { token })
    assert.equal(food.status, 200)
    assert.equal(food.body.data.total, 3)
    assert.deepEqual(food.body.data.summary, { count: 3, totalCents: 142000 })
    assert.deepEqual(
      food.body.data.items.map((item) => item.id),
      [`r_${fixtures.run}_3`, `r_${fixtures.run}_1`, `r_${fixtures.run}_5`],
    )

    const foodMarch = await request(
      'GET',
      `${base}&categoryId=c_food&from=2001-03-01&to=2001-03-31`,
      { token },
    )
    assert.equal(foodMarch.status, 200)
    assert.equal(foodMarch.body.data.total, 2)
    assert.deepEqual(foodMarch.body.data.summary, { count: 2, totalCents: 62000 })

    const singleDay = await request('GET', `${base}&from=2001-03-05&to=2001-03-05`, { token })
    assert.equal(singleDay.status, 200)
    assert.equal(singleDay.body.data.total, 2)
    assert.deepEqual(singleDay.body.data.summary, { count: 2, totalCents: 15000 })
    assert.deepEqual(
      singleDay.body.data.items.map((item) => item.id),
      [`r_${fixtures.run}_2`, `r_${fixtures.run}_1`],
    )

    const custom = await request('GET', `${base}&categoryId=${fixtures.customCategoryId}`, { token })
    assert.equal(custom.status, 200)
    assert.equal(custom.body.data.total, 1)
    assert.equal(custom.body.data.summary.totalCents, 20000)
  })

  it('支持按金额区间、备注关键词筛选并校验参数', async () => {
    const token = superLogin.body.data.token
    const base = `/api/admin/records?userId=${fixtures.userAId}`

    const range = await request('GET', `${base}&minAmountCents=20000&maxAmountCents=50000`, { token })
    assert.equal(range.status, 200)
    assert.equal(range.body.data.total, 2)
    assert.deepEqual(range.body.data.summary, { count: 2, totalCents: 70000 })
    assert.deepEqual(
      range.body.data.items.map((item) => item.id),
      [`r_${fixtures.run}_4`, `r_${fixtures.run}_3`],
    )

    const minOnly = await request('GET', `${base}&minAmountCents=20000`, { token })
    assert.equal(minOnly.status, 200)
    assert.equal(minOnly.body.data.total, 3)
    assert.equal(minOnly.body.data.summary.totalCents, 150000)

    const maxOnly = await request('GET', `${base}&maxAmountCents=3000`, { token })
    assert.equal(maxOnly.status, 200)
    assert.equal(maxOnly.body.data.total, 1)
    assert.equal(maxOnly.body.data.items[0].id, `r_${fixtures.run}_2`)

    const keyword = await request('GET', `${base}&keyword=${encodeURIComponent('地铁')}`, { token })
    assert.equal(keyword.status, 200)
    assert.equal(keyword.body.data.total, 1)
    assert.equal(keyword.body.data.items[0].id, `r_${fixtures.run}_2`)

    const wildcard = await request('GET', `${base}&keyword=${encodeURIComponent('%')}`, { token })
    assert.equal(wildcard.status, 200)
    assert.equal(wildcard.body.data.total, 0)

    for (const badQuery of [
      'minAmountCents=30000&maxAmountCents=20000',
      'minAmountCents=abc',
      'maxAmountCents=-1',
      `categoryId=${'c'.repeat(41)}`,
    ]) {
      const res = await request('GET', `${base}&${badQuery}`, { token })
      assert.equal(res.status, 400, `${badQuery} 应返回 400`)
      assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    }
  })

  it('分页参数按 20/50/100 校验，越界页码返回空列表，非法参数返回 400', async () => {
    const token = superLogin.body.data.token
    const base = `/api/admin/records?userId=${fixtures.userAId}`

    const page2 = await request('GET', `${base}&page=2&pageSize=20`, { token })
    assert.equal(page2.status, 200)
    assert.equal(page2.body.data.page, 2)
    assert.equal(page2.body.data.pageSize, 20)
    assert.equal(page2.body.data.total, 5)
    assert.equal(page2.body.data.totalPages, 1)
    assert.deepEqual(page2.body.data.summary, { count: 5, totalCents: 165000 })
    assert.deepEqual(page2.body.data.items, [])

    const size50 = await request('GET', `${base}&pageSize=50`, { token })
    assert.equal(size50.status, 200)
    assert.equal(size50.body.data.pageSize, 50)
    assert.equal(size50.body.data.items.length, 5)

    for (const badQuery of [
      'page=0',
      'page=abc',
      'pageSize=30',
      'pageSize=2',
      'from=2001-03-01',
      'to=2001-03-31',
      'from=2001-03-10&to=2001-03-01',
      'from=2001-02-30&to=2001-03-01',
    ]) {
      const res = await request('GET', `${base}&${badQuery}`, { token })
      assert.equal(res.status, 400, `${badQuery} 应返回 400`)
    }
  })

  it('账单详情按复合主键读取，跨用户或不存在返回 404', async () => {
    const token = superLogin.body.data.token
    const record1 = `r_${fixtures.run}_1`
    const res = await request('GET', `/api/admin/records/${fixtures.userAId}/${record1}`, { token })
    assert.equal(res.status, 200)
    const record = res.body.data.record
    assert.equal(record.id, record1)
    assert.equal(record.userId, fixtures.userAId)
    assert.equal(record.amount, 12000)
    assert.equal(record.categoryName, '餐饮')
    assert.equal(record.spendDate, '2001-03-05')
    assert.equal(record.recordTime, '12:00')
    assert.equal(record.note, '测试午餐')

    const wrongUser = await request('GET', `/api/admin/records/${fixtures.userBId}/${record1}`, {
      token,
    })
    assert.equal(wrongUser.status, 404)
    assert.equal(wrongUser.body.error.code, 'NOT_FOUND')

    const missing = await request('GET', `/api/admin/records/${fixtures.userAId}/r_missing`, {
      token,
    })
    assert.equal(missing.status, 404)

    const badUser = await request('GET', `/api/admin/records/abc/${record1}`, { token })
    assert.equal(badUser.status, 400)
  })
})

/* ========================================================================== */
describe('权限与角色隔离', () => {
  it('VIEWER 可查看总览、用户、账单与分类选项', async () => {
    const token = viewerLogin.body.data.token
    const paths = [
      '/api/admin/dashboard',
      '/api/admin/users',
      `/api/admin/users/${fixtures.userAId}`,
      '/api/admin/records',
      '/api/admin/category-options',
    ]
    for (const path of paths) {
      const res = await request('GET', path, { token })
      assert.equal(res.status, 200, `VIEWER 访问 ${path} 应返回 200`)
    }
  })

  it('VIEWER 访问分析报表、分类统计与系统管理返回 403', async () => {
    const token = viewerLogin.body.data.token
    const paths = [
      '/api/admin/analytics',
      '/api/admin/categories',
      '/api/admin/admins',
      '/api/admin/audit-logs',
    ]
    for (const path of paths) {
      const res = await request('GET', path, { token })
      assert.equal(res.status, 403, `VIEWER 访问 ${path} 应返回 403`)
      assert.equal(res.body.error.code, 'FORBIDDEN')
    }
    const create = await request('POST', '/api/admin/admins', {
      token,
      body: { username: 'viewer_try', password: 'ViewerTry@12345', roleCode: 'VIEWER' },
    })
    assert.equal(create.status, 403)
    assert.equal(create.body.error.code, 'FORBIDDEN')
  })

  it('ANALYST 可访问分析报表与分类统计，但不能进入系统管理', async () => {
    const token = analystLogin.body.data.token
    for (const path of [
      '/api/admin/dashboard',
      '/api/admin/analytics',
      '/api/admin/categories',
      '/api/admin/category-options',
      '/api/admin/users',
      '/api/admin/records',
    ]) {
      const res = await request('GET', path, { token })
      assert.equal(res.status, 200, `ANALYST 访问 ${path} 应返回 200`)
    }
    const denied = [
      ['GET', '/api/admin/admins'],
      ['GET', '/api/admin/audit-logs'],
      ['POST', '/api/admin/admins'],
      ['PATCH', `/api/admin/admins/${fixtures.adminIds.viewer}`],
      ['POST', `/api/admin/admins/${fixtures.adminIds.viewer}/reset-password`],
    ]
    for (const [method, path] of denied) {
      const res = await request(method, path, {
        token,
        body: method === 'GET' ? undefined : { status: 'DISABLED' },
      })
      assert.equal(res.status, 403, `ANALYST ${method} ${path} 应返回 403`)
      assert.equal(res.body.error.code, 'FORBIDDEN')
    }
  })

  it('伪造令牌、缺失令牌与错误认证头统一返回 401', async () => {
    const variants = [
      {},
      { token: 'a'.repeat(64) },
      { headers: { Authorization: 'Bearer' } },
      { headers: { Authorization: 'Token abc' } },
    ]
    for (const options of variants) {
      const res = await request('GET', '/api/admin/users', options)
      assert.equal(res.status, 401)
      assert.equal(res.body.error.code, 'UNAUTHORIZED')
    }
  })
})

/* ========================================================================== */
describe('管理员管理与审计日志', () => {
  const createdPassword = 'CreatedPass@123'
  let createdAdmin = null
  let createdToken = null
  let enabledToken = null

  it('管理员列表返回角色说明与全部管理员，且不泄露密码哈希', async () => {
    const res = await request('GET', '/api/admin/admins', { token: superLogin.body.data.token })
    assert.equal(res.status, 200)
    const { admins, roles } = res.body.data
    assert.deepEqual(
      roles.map((role) => role.code),
      ['SUPER_ADMIN', 'ANALYST', 'VIEWER'],
    )
    assert.ok(roles.every((role) => role.name && role.description))
    const found = admins.find((item) => item.username === fixtures.usernames.super)
    assert.ok(found)
    assert.equal(found.displayName, '测试超管')
    assert.equal(found.role.code, 'SUPER_ADMIN')
    assert.equal(found.status, 'ACTIVE')
    assert.ok(found.passwordChangedAt)
    const raw = JSON.stringify(res.body)
    assert.ok(!raw.includes('password_hash'))
    assert.ok(!raw.includes('passwordHash'))
    assert.ok(!raw.includes(fixtures.password))
  })

  it('新增管理员校验参数、拒绝重复用户名并返回 201', async () => {
    const token = superLogin.body.data.token
    const username = `t_created_${fixtures.run}`
    const invalidBodies = [
      { username: 'ab', password: createdPassword, roleCode: 'ANALYST' },
      { username: 'has space', password: createdPassword, roleCode: 'ANALYST' },
      { username, password: 'short', roleCode: 'ANALYST' },
      { username, password: createdPassword, roleCode: 'NOT_A_ROLE' },
      { username, password: createdPassword },
      { password: createdPassword, roleCode: 'ANALYST' },
    ]
    for (const body of invalidBodies) {
      const res = await request('POST', '/api/admin/admins', { token, body })
      assert.equal(res.status, 400, `${JSON.stringify(body)} 应返回 400`)
      assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    }

    const payload = {
      username,
      password: createdPassword,
      displayName: '临时分析员',
      roleCode: 'ANALYST',
    }
    const created = await request('POST', '/api/admin/admins', { token, body: payload })
    assert.equal(created.status, 201)
    createdAdmin = created.body.data.admin
    fixtures.createdAdminIds.push(createdAdmin.id)
    fixtures.testAdminUsernames.push(createdAdmin.username)

    assert.equal(createdAdmin.username, username)
    assert.equal(createdAdmin.displayName, '临时分析员')
    assert.deepEqual(createdAdmin.role, { code: 'ANALYST', name: '数据分析员' })
    assert.equal(createdAdmin.status, 'ACTIVE')
    assert.equal(createdAdmin.lastLoginAt, null)
    assert.ok(createdAdmin.passwordChangedAt)
    const rawCreated = JSON.stringify(created.body)
    assert.ok(!rawCreated.includes('password_hash'))
    assert.ok(!rawCreated.includes('passwordHash'))
    assert.ok(!rawCreated.includes(createdPassword))

    const duplicate = await request('POST', '/api/admin/admins', { token, body: payload })
    assert.equal(duplicate.status, 409)
    assert.equal(duplicate.body.error.code, 'USERNAME_TAKEN')
  })

  it('新增管理员可登录；角色变更立即生效，显示名可更新', async () => {
    assert.ok(createdAdmin, '依赖上一条用例创建的管理员')
    const first = await login(createdAdmin.username, createdPassword)
    assert.equal(first.status, 200)
    assert.equal(first.body.data.admin.role.code, 'ANALYST')
    assert.equal(first.body.data.admin.displayName, '临时分析员')
    createdToken = first.body.data.token

    const analyticsOk = await request('GET', '/api/admin/analytics', { token: createdToken })
    assert.equal(analyticsOk.status, 200)

    const token = superLogin.body.data.token
    const demoted = await request('PATCH', `/api/admin/admins/${createdAdmin.id}`, {
      token,
      body: { roleCode: 'VIEWER' },
    })
    assert.equal(demoted.status, 200)
    assert.equal(demoted.body.data.admin.role.code, 'VIEWER')

    const analyticsDenied = await request('GET', '/api/admin/analytics', { token: createdToken })
    assert.equal(analyticsDenied.status, 403)
    assert.equal(analyticsDenied.body.error.code, 'FORBIDDEN')

    const me = await request('GET', '/api/admin/auth/me', { token: createdToken })
    assert.equal(me.status, 200)
    assert.equal(me.body.data.admin.role.code, 'VIEWER')

    const renamed = await request('PATCH', `/api/admin/admins/${createdAdmin.id}`, {
      token,
      body: { displayName: '临时只读', roleCode: 'VIEWER', status: 'ACTIVE' },
    })
    assert.equal(renamed.status, 200)
    assert.equal(renamed.body.data.admin.displayName, '临时只读')
    createdAdmin = renamed.body.data.admin

    const badRole = await request('PATCH', `/api/admin/admins/${createdAdmin.id}`, {
      token,
      body: { roleCode: 'BAD' },
    })
    assert.equal(badRole.status, 400)
    const badStatus = await request('PATCH', `/api/admin/admins/${createdAdmin.id}`, {
      token,
      body: { status: 'PAUSED' },
    })
    assert.equal(badStatus.status, 400)
    const missing = await request('PATCH', '/api/admin/admins/999999999999', {
      token,
      body: { status: 'DISABLED' },
    })
    assert.equal(missing.status, 404)
    const badId = await request('PATCH', '/api/admin/admins/abc', {
      token,
      body: { status: 'DISABLED' },
    })
    assert.equal(badId.status, 400)
  })

  it('禁用管理员立即撤销全部会话，重新启用后可再次登录', async () => {
    assert.ok(createdAdmin, '依赖已创建的管理员')
    const token = superLogin.body.data.token
    const session = await login(createdAdmin.username, createdPassword)
    assert.equal(session.status, 200)
    const liveToken = session.body.data.token
    assert.equal((await request('GET', '/api/admin/dashboard', { token: liveToken })).status, 200)

    const disabled = await request('PATCH', `/api/admin/admins/${createdAdmin.id}`, {
      token,
      body: { status: 'DISABLED' },
    })
    assert.equal(disabled.status, 200)
    assert.equal(disabled.body.data.admin.status, 'DISABLED')

    const revoked = await request('GET', '/api/admin/dashboard', { token: liveToken })
    assert.equal(revoked.status, 401)
    assert.equal(revoked.body.error.code, 'UNAUTHORIZED')

    const loginDenied = await login(createdAdmin.username, createdPassword)
    assert.equal(loginDenied.status, 403)
    assert.equal(loginDenied.body.error.code, 'ACCOUNT_DISABLED')

    const enabled = await request('PATCH', `/api/admin/admins/${createdAdmin.id}`, {
      token,
      body: { status: 'ACTIVE' },
    })
    assert.equal(enabled.status, 200)
    assert.equal(enabled.body.data.admin.status, 'ACTIVE')

    const relogin = await login(createdAdmin.username, createdPassword)
    assert.equal(relogin.status, 200)
    enabledToken = relogin.body.data.token
    assert.equal((await request('GET', '/api/admin/dashboard', { token: enabledToken })).status, 200)
  })

  it('重置密码会撤销全部会话，旧密码失效、新密码可登录', async () => {
    assert.ok(createdAdmin && enabledToken, '依赖已启用管理员')
    const token = superLogin.body.data.token
    const newPassword = 'NewPass@123456'

    const short = await request('POST', `/api/admin/admins/${createdAdmin.id}/reset-password`, {
      token,
      body: { newPassword: 'short' },
    })
    assert.equal(short.status, 400)
    assert.equal(short.body.error.code, 'VALIDATION_ERROR')

    const reset = await request('POST', `/api/admin/admins/${createdAdmin.id}/reset-password`, {
      token,
      body: { newPassword },
    })
    assert.equal(reset.status, 200)
    assert.equal(reset.body.data.id, createdAdmin.id)

    const revoked = await request('GET', '/api/admin/dashboard', { token: enabledToken })
    assert.equal(revoked.status, 401)

    const oldLogin = await login(createdAdmin.username, createdPassword)
    assert.equal(oldLogin.status, 401)
    assert.equal(oldLogin.body.error.code, 'INVALID_CREDENTIALS')

    const newLogin = await login(createdAdmin.username, newPassword)
    assert.equal(newLogin.status, 200)
    const newToken = newLogin.body.data.token
    assert.equal((await request('GET', '/api/admin/dashboard', { token: newToken })).status, 200)

    const missing = await request('POST', '/api/admin/admins/999999999999/reset-password', {
      token,
      body: { newPassword },
    })
    assert.equal(missing.status, 404)
  })

  it('审计日志记录登录、退出与管理员变更，并支持按管理员、动作、结果与日期筛选', async () => {
    const token = superLogin.body.data.token
    const superId = fixtures.adminIds.super

    const all = await request('GET', `/api/admin/audit-logs?adminId=${superId}&pageSize=100`, {
      token,
    })
    assert.equal(all.status, 200)
    const data = all.body.data
    assert.equal(data.page, 1)
    assert.equal(data.pageSize, 100)
    assert.ok(data.total >= 5)
    assert.equal(data.totalPages, Math.max(1, Math.ceil(data.total / 100)))
    assert.ok(data.items.every((item) => item.adminUserId === superId))
    assert.ok(data.items.every((item) => item.adminUsername === fixtures.usernames.super))
    assert.ok(data.items.every((item) => !Number.isNaN(Date.parse(item.createdAt))))

    const createdLogs = data.items.filter(
      (item) => item.action === 'CREATE_ADMIN' && item.targetId === createdAdmin.id,
    )
    assert.equal(createdLogs.length, 1)
    assert.equal(createdLogs[0].targetType, 'ADMIN_USER')
    assert.equal(createdLogs[0].result, 'SUCCESS')
    assert.equal(createdLogs[0].detail.username, createdAdmin.username)
    assert.equal(createdLogs[0].detail.roleCode, 'ANALYST')
    assert.equal(createdLogs[0].detail.displayName, '临时分析员')

    const updateLogs = data.items.filter(
      (item) => item.action === 'UPDATE_ADMIN' && item.targetId === createdAdmin.id,
    )
    assert.ok(updateLogs.length >= 3)
    assert.ok(updateLogs.some((log) => log.detail.changes?.roleCode === 'VIEWER'))
    assert.ok(updateLogs.some((log) => log.detail.changes?.status === 'DISABLED'))

    const resetLogs = data.items.filter(
      (item) => item.action === 'RESET_ADMIN_PASSWORD' && item.targetId === createdAdmin.id,
    )
    assert.equal(resetLogs.length, 1)
    assert.equal(resetLogs[0].detail.username, createdAdmin.username)

    const failedLogins = await request(
      'GET',
      '/api/admin/audit-logs?action=LOGIN_FAILED&result=FAILURE&pageSize=100',
      { token },
    )
    assert.equal(failedLogins.status, 200)
    assert.ok(failedLogins.body.data.total >= 3)
    assert.ok(
      failedLogins.body.data.items.every(
        (item) => item.action === 'LOGIN_FAILED' && item.result === 'FAILURE',
      ),
    )
    const unknownLog = failedLogins.body.data.items.find(
      (item) => item.adminUsername === fixtures.usernames.unknown,
    )
    assert.ok(unknownLog)
    assert.equal(unknownLog.adminUserId, null)
    assert.equal(unknownLog.detail.reason, 'invalid_credentials')
    const lockLog = failedLogins.body.data.items.find(
      (item) => item.adminUsername === fixtures.usernames.lock,
    )
    assert.ok(lockLog)

    const logout = await request('GET', '/api/admin/audit-logs?action=LOGOUT&pageSize=100', { token })
    assert.equal(logout.status, 200)
    assert.ok(logout.body.data.items.some((item) => item.adminUsername === fixtures.usernames.super))

    const today = todayInZone(config.timezone)
    const todayLogs = await request(
      'GET',
      `/api/admin/audit-logs?from=${today}&to=${today}&pageSize=100`,
      { token },
    )
    assert.equal(todayLogs.status, 200)
    assert.ok(todayLogs.body.data.total >= 1)
    assert.ok(
      todayLogs.body.data.items.some((item) => item.adminUsername === fixtures.usernames.super),
    )

    const pageOne = await request('GET', '/api/admin/audit-logs?page=1&pageSize=20', { token })
    assert.equal(pageOne.status, 200)
    assert.equal(pageOne.body.data.pageSize, 20)
    assert.ok(pageOne.body.data.items.length <= 20)
  })

  it('审计日志参数非法返回 400，日志内容不包含密码与令牌', async () => {
    const token = superLogin.body.data.token
    for (const query of [
      'action=bad',
      'result=OK',
      'adminId=abc',
      'from=2001-03-01',
      'to=2001-03-31',
      'from=2001-03-10&to=2001-03-01',
      'page=0',
      'pageSize=30',
    ]) {
      const res = await request('GET', `/api/admin/audit-logs?${query}`, { token })
      assert.equal(res.status, 400, `${query} 应返回 400`)
    }

    const logs = await request('GET', '/api/admin/audit-logs?pageSize=100', { token })
    assert.equal(logs.status, 200)
    const raw = JSON.stringify(logs.body)
    for (const secret of [
      fixtures.password,
      createdPassword,
      'NewPass@123456',
      superLogin.body.data.token,
      viewerLogin.body.data.token,
      createdToken ?? '__none__',
    ]) {
      if (secret === '__none__') continue
      assert.ok(!raw.includes(secret), '审计日志不应包含密码或会话令牌')
    }
  })
})

/* ========================================================================== */
describe('错误处理与未知路由', () => {
  it('未知接口返回 404 JSON，非法 JSON 请求体返回 400', async () => {
    const missing = await request('GET', '/api/admin/not-exist', {
      token: superLogin.body.data.token,
    })
    assert.equal(missing.status, 404)
    assert.equal(missing.body.error.code, 'NOT_FOUND')

    const invalidJson = await request('POST', '/api/admin/auth/login', { body: '{bad json' })
    assert.equal(invalidJson.status, 400)
    assert.ok(invalidJson.body.error)
  })
})
