import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import 'dotenv/config'
import { hashSync } from 'bcryptjs'
import { loadConfig } from '../src/config/env.js'
import { createPool } from '../src/db/pool.js'
import { createApp } from '../src/app.js'
import { daysInMonth, getZonedNow, shiftMonth } from '../src/utils/datetime.js'

const baseConfig = loadConfig(process.env)
const TZ = baseConfig.timezone
const TEST_PASSWORD = 'Test-password-123!'

const PRESET_CATEGORIES = [
  { id: 'c_food', name: '餐饮', icon: '🍜', color: '#DB4241' },
  { id: 'c_grocery', name: '买菜', icon: '🥬', color: '#269E5F' },
  { id: 'c_transport', name: '交通', icon: '🚌', color: '#288DD4' },
  { id: 'c_shopping', name: '购物', icon: '🛒', color: '#CA4BB5' },
  { id: 'c_housing', name: '居住', icon: '🏠', color: '#7D5EE0' },
  { id: 'c_utilities', name: '水电燃气', icon: '💡', color: '#B38F12' },
  { id: 'c_telecom', name: '通讯', icon: '📱', color: '#1397A3' },
  { id: 'c_medical', name: '医疗', icon: '💊', color: '#DB4241' },
  { id: 'c_study', name: '学习', icon: '📚', color: '#288DD4' },
  { id: 'c_entertainment', name: '娱乐', icon: '🎮', color: '#DC701C' },
  { id: 'c_fashion', name: '服饰美容', icon: '👗', color: '#CA4BB5' },
  { id: 'c_gifts', name: '人情', icon: '🎁', color: '#DC701C' },
  { id: 'c_pet', name: '宠物', icon: '🐾', color: '#269E5F' },
  { id: 'c_other', name: '其他', icon: '📦', color: '#8A9099' },
]

const now = getZonedNow(TZ)
const prevMonth = shiftMonth(now.month, -1)
const prevPrevMonth = shiftMonth(prevMonth, -1)
const prevMonthDays = daysInMonth(prevMonth)

function monthDate(month, day) {
  return `${month}-${String(day).padStart(2, '0')}`
}

function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

let pool
let server
let baseUrl
const createdUserIds = []

let alice
let bob
let statsUser
let aliceToken
let bobToken
let statsToken
let r1
let bobRecordId = null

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

async function request(url, { method = 'GET', token, body } = {}) {
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const init = { method, headers }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(body)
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

async function createTestUser(account, passwordHash, extraCategories = []) {
  const [created] = await pool.execute(
    'INSERT INTO users (account, password_hash) VALUES (?, ?)',
    [account, passwordHash],
  )
  const userId = String(created.insertId)
  createdUserIds.push(userId)

  const categories = [
    ...PRESET_CATEGORIES.map((category, index) => ({ ...category, order: index + 1, preset: true })),
    ...extraCategories,
  ]
  for (const category of categories) {
    await pool.execute(
      `INSERT INTO categories (user_id, id, name, icon, color, sort_order, is_preset)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        category.id,
        category.name,
        category.icon,
        category.color,
        category.order,
        category.preset ? 1 : 0,
      ],
    )
  }
  await pool.execute(
    "INSERT INTO user_settings (user_id, last_category_id) VALUES (?, 'c_food')",
    [userId],
  )
  return { id: userId, account }
}

async function loginAs(account) {
  const res = await request(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    body: { account, password: TEST_PASSWORD },
  })
  assert.equal(res.status, 200)
  return res.body.data.token
}

function postRecord(token, body) {
  return request(`${baseUrl}/api/records`, { method: 'POST', token, body })
}

before(async () => {
  pool = createPool(baseConfig.db)
  await pool.query('SELECT 1')

  const suffix = randomUUID().slice(0, 8)
  const passwordHash = hashSync(TEST_PASSWORD, 10)

  alice = await createTestUser(`__t_a_${suffix}`, passwordHash)
  bob = await createTestUser(`__t_b_${suffix}`, passwordHash, [
    { id: 'c_bob', name: '专属', icon: '🎁', color: '#7D5EE0', order: 20, preset: false },
  ])
  statsUser = await createTestUser(`__t_s_${suffix}`, passwordHash)

  const app = createApp({
    config: { ...baseConfig, rateLimit: { ...baseConfig.rateLimit, limit: 1000 } },
    pool,
  })
  const started = await listen(app)
  server = started.server
  baseUrl = started.url

  aliceToken = await loginAs(alice.account)
  bobToken = await loginAs(bob.account)
  statsToken = await loginAs(statsUser.account)
})

after(async () => {
  if (server) await closeServer(server)
  if (pool) {
    for (const userId of createdUserIds) {
      try {
        await pool.execute('DELETE FROM records WHERE user_id = ?', [userId])
        await pool.execute('DELETE FROM user_settings WHERE user_id = ?', [userId])
        await pool.execute('DELETE FROM categories WHERE user_id = ?', [userId])
        await pool.execute('DELETE FROM users WHERE id = ?', [userId])
      } catch {
        /* 清理失败不覆盖测试结果 */
      }
    }
    await pool.end()
  }
})

test('首页与统计接口都要求登录，数据响应禁止缓存', async () => {
  for (const [method, path] of [
    ['GET', '/api/categories'],
    ['GET', '/api/settings'],
    ['GET', '/api/records'],
    ['GET', '/api/home'],
    ['POST', '/api/records'],
    ['GET', '/api/records/r_any'],
    ['PUT', '/api/records/r_any'],
    ['DELETE', '/api/records/r_any'],
    ['GET', '/api/stats'],
  ]) {
    const res = await request(`${baseUrl}${path}`, { method })
    assert.equal(res.status, 401, `${method} ${path}`)
    assert.equal(res.body.error.code, 'UNAUTHORIZED')
  }

  const withToken = await request(`${baseUrl}/api/categories`, { token: aliceToken })
  assert.equal(withToken.status, 200)
  assert.match(withToken.headers.get('cache-control') ?? '', /no-store/)
})

test('分类列表与设置按用户返回，分类字段与前端一致', async () => {
  const aliceCategories = await request(`${baseUrl}/api/categories`, { token: aliceToken })
  assert.equal(aliceCategories.status, 200)
  const list = aliceCategories.body.data.categories
  assert.equal(list.length, 14)
  assert.deepEqual(list[0], {
    id: 'c_food',
    name: '餐饮',
    icon: '🍜',
    color: '#DB4241',
    order: 1,
    preset: true,
  })
  assert.equal(list.at(-1).id, 'c_other')

  const bobCategories = await request(`${baseUrl}/api/categories`, { token: bobToken })
  assert.equal(bobCategories.body.data.categories.length, 15)
  assert.ok(bobCategories.body.data.categories.some((c) => c.id === 'c_bob'))
  assert.ok(!list.some((c) => c.id === 'c_bob'))

  const settings = await request(`${baseUrl}/api/settings`, { token: aliceToken })
  assert.equal(settings.status, 200)
  assert.deepEqual(settings.body.data.settings, {
    lastCategoryId: 'c_food',
    lastPayment: null,
    lastBackupAt: null,
  })
})

test('新增账单：自动生成 ID 与时间、保存分类设置，并执行完整校验', async () => {
  const bobRecord = await postRecord(bobToken, {
    amount: 10000,
    categoryId: 'c_food',
    date: now.date,
    note: 'bob 的账单',
  })
  assert.equal(bobRecord.status, 201)
  bobRecordId = bobRecord.body.data.record.id

  const first = await postRecord(aliceToken, {
    amount: 3200,
    categoryId: 'c_food',
    date: now.date,
    note: '  午餐 牛肉面  ',
  })
  assert.equal(first.status, 201)
  r1 = first.body.data.record

  assert.match(r1.id, /^r_[a-z0-9]+$/)
  assert.equal(r1.amount, 3200)
  assert.equal(r1.categoryId, 'c_food')
  assert.equal(r1.date, now.date)
  assert.match(r1.time, /^([01]\d|2[0-3]):[0-5]\d$/)
  assert.equal(r1.note, '午餐 牛肉面')
  assert.equal(r1.payment, null)
  assert.ok(!Number.isNaN(Date.parse(r1.createdAt)))
  assert.deepEqual(r1.category, {
    id: 'c_food',
    name: '餐饮',
    icon: '🍜',
    color: '#DB4241',
    order: 1,
    preset: true,
  })

  const second = await postRecord(aliceToken, {
    amount: 400,
    categoryId: 'c_transport',
    date: now.date,
    note: '地铁',
  })
  assert.equal(second.status, 201)

  const prevMonthRecord = await postRecord(aliceToken, {
    amount: 8900,
    categoryId: 'c_shopping',
    date: monthDate(prevMonth, 15),
    note: '',
  })
  assert.equal(prevMonthRecord.status, 201)

  // 备注按 Unicode 码点计数：100 个 emoji 允许
  const emojiNote = '😀'.repeat(100)
  const emojiRecord = await postRecord(aliceToken, {
    amount: 100,
    categoryId: 'c_grocery',
    date: now.date,
    note: emojiNote,
  })
  assert.equal(emojiRecord.status, 201)
  assert.equal(Array.from(emojiRecord.body.data.record.note).length, 100)

  const settings = await request(`${baseUrl}/api/settings`, { token: aliceToken })
  assert.equal(settings.body.data.settings.lastCategoryId, 'c_grocery')

  const valid = { amount: 100, categoryId: 'c_food', date: now.date, note: '' }
  const invalidCases = [
    [[], '请求体格式不正确'],
    [{}, '金额'],
    [{ ...valid, amount: 0 }, '金额'],
    [{ ...valid, amount: 1.5 }, '金额'],
    [{ ...valid, amount: 100000000 }, '金额'],
    [{ ...valid, amount: '100' }, '金额'],
    [{ ...valid, categoryId: '' }, '请选择分类'],
    [{ ...valid, categoryId: 'c_nope' }, '分类不存在'],
    [{ ...valid, categoryId: 'c_bob' }, '分类不存在'],
    [{ ...valid, date: '2026-02-30' }, '日期不正确'],
    [{ ...valid, date: '2026/12/01' }, '日期格式'],
    [{ ...valid, date: '1999-12-31' }, '不能早于'],
    [{ ...valid, date: addDays(now.date, 1) }, '不能晚于今天'],
    [{ ...valid, note: '字'.repeat(101) }, '备注最多 100 字'],
    [{ ...valid, note: 123 }, '备注必须是文本'],
    [{ ...valid, time: '10:00' }, '不支持的字段'],
  ]

  for (const [body, expectedMessage] of invalidCases) {
    const res = await postRecord(aliceToken, body)
    assert.equal(res.status, 400, JSON.stringify(body))
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    assert.match(res.body.error.message, new RegExp(expectedMessage))
  }

  const list = await request(`${baseUrl}/api/records?month=${now.month}`, { token: aliceToken })
  assert.equal(list.body.data.records.length, 3)
})

test('首页列表：按当前用户和月份返回，排序与概览口径正确', async () => {
  const current = await request(`${baseUrl}/api/records?month=${now.month}`, { token: aliceToken })
  assert.equal(current.status, 200)
  const data = current.body.data
  assert.equal(data.month, now.month)
  assert.equal(data.isCurrentMonth, true)
  assert.equal(data.records.length, 3)
  assert.deepEqual(data.summary, { totalCents: 3700, count: 3, todayTotalCents: 3700 })
  assert.ok(data.records.every((record) => record.date === now.date))
  assert.ok(data.records.every((record) => record.id !== bobRecordId))

  const expectedOrder = [...data.records].sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (b.time ?? '').localeCompare(a.time ?? '') ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id),
  )
  assert.deepEqual(
    data.records.map((record) => record.id),
    expectedOrder.map((record) => record.id),
  )

  const previous = await request(`${baseUrl}/api/records?month=${prevMonth}`, {
    token: aliceToken,
  })
  assert.equal(previous.status, 200)
  assert.equal(previous.body.data.isCurrentMonth, false)
  assert.equal(previous.body.data.records.length, 1)
  assert.equal(previous.body.data.records[0].categoryId, 'c_shopping')
  assert.deepEqual(previous.body.data.summary, {
    totalCents: 8900,
    count: 1,
    todayTotalCents: 0,
  })

  const empty = await request(`${baseUrl}/api/records?month=${prevPrevMonth}`, {
    token: aliceToken,
  })
  assert.deepEqual(empty.body.data.summary, { totalCents: 0, count: 0, todayTotalCents: 0 })
  assert.deepEqual(empty.body.data.records, [])
  assert.equal(empty.body.data.isCurrentMonth, false)

  const defaultMonth = await request(`${baseUrl}/api/records`, { token: aliceToken })
  assert.equal(defaultMonth.body.data.month, now.month)
  assert.equal(defaultMonth.body.data.records.length, 3)

  const bobList = await request(`${baseUrl}/api/records?month=${now.month}`, { token: bobToken })
  assert.equal(bobList.body.data.records.length, 1)
  assert.equal(bobList.body.data.records[0].id, bobRecordId)
  assert.deepEqual(bobList.body.data.summary, {
    totalCents: 10000,
    count: 1,
    todayTotalCents: 10000,
  })

  for (const badMonth of ['2026-13', '2026-1', 'abc', shiftMonth(now.month, 1), '1999-12', '']) {
    const res = await request(`${baseUrl}/api/records?month=${encodeURIComponent(badMonth)}`, {
      token: aliceToken,
    })
    assert.equal(res.status, 400, `month=${badMonth}`)
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
  }
})

test('首页聚合接口：一次返回概览、账单、分类与设置', async () => {
  const res = await request(`${baseUrl}/api/home?month=${now.month}`, { token: aliceToken })
  assert.equal(res.status, 200)
  const data = res.body.data

  assert.equal(data.month, now.month)
  assert.equal(data.isCurrentMonth, true)
  assert.deepEqual(data.summary, { totalCents: 3700, count: 3, todayTotalCents: 3700 })
  assert.equal(data.records.length, 3)
  assert.equal(data.categories.length, 14)
  assert.equal(data.categories[0].id, 'c_food')
  assert.equal(data.categories.at(-1).id, 'c_other')
  assert.equal(data.settings.lastCategoryId, 'c_grocery')

  const previous = await request(`${baseUrl}/api/home?month=${prevMonth}`, { token: aliceToken })
  assert.equal(previous.status, 200)
  assert.equal(previous.body.data.isCurrentMonth, false)
  assert.equal(previous.body.data.records.length, 1)
  assert.deepEqual(previous.body.data.summary, {
    totalCents: 8900,
    count: 1,
    todayTotalCents: 0,
  })

  const bobHome = await request(`${baseUrl}/api/home?month=${now.month}`, { token: bobToken })
  assert.equal(bobHome.body.data.categories.length, 15)
  assert.equal(bobHome.body.data.records.length, 1)
  assert.equal(bobHome.body.data.summary.totalCents, 10000)

  const badMonth = await request(`${baseUrl}/api/home?month=${shiftMonth(now.month, 1)}`, {
    token: aliceToken,
  })
  assert.equal(badMonth.status, 400)
})

test('单条查询与编辑：只有本人可以访问，编辑保留时间和创建时间', async () => {
  const own = await request(`${baseUrl}/api/records/${r1.id}`, { token: aliceToken })
  assert.equal(own.status, 200)
  assert.equal(own.body.data.record.id, r1.id)

  const crossUser = await request(`${baseUrl}/api/records/${r1.id}`, { token: bobToken })
  assert.equal(crossUser.status, 404)
  assert.equal(crossUser.body.error.code, 'NOT_FOUND')

  const missing = await request(`${baseUrl}/api/records/r_missing`, { token: aliceToken })
  assert.equal(missing.status, 404)

  const updated = await request(`${baseUrl}/api/records/${r1.id}`, {
    method: 'PUT',
    token: aliceToken,
    body: { amount: 4567, categoryId: 'c_medical', date: now.date, note: '  修改后的备注  ' },
  })
  assert.equal(updated.status, 200)
  const record = updated.body.data.record
  assert.equal(record.amount, 4567)
  assert.equal(record.categoryId, 'c_medical')
  assert.equal(record.category.name, '医疗')
  assert.equal(record.note, '修改后的备注')
  assert.equal(record.time, r1.time)
  assert.equal(record.createdAt, r1.createdAt)
  assert.ok(!Number.isNaN(Date.parse(record.updatedAt)))

  const settings = await request(`${baseUrl}/api/settings`, { token: aliceToken })
  assert.equal(settings.body.data.settings.lastCategoryId, 'c_medical')

  const bobUpdate = await request(`${baseUrl}/api/records/${r1.id}`, {
    method: 'PUT',
    token: bobToken,
    body: { amount: 1, categoryId: 'c_food', date: now.date, note: '' },
  })
  assert.equal(bobUpdate.status, 404)

  for (const [body, expectedMessage] of [
    [{ amount: 0, categoryId: 'c_food', date: now.date, note: '' }, '金额'],
    [{ amount: 100, categoryId: 'c_food', date: addDays(now.date, 1), note: '' }, '不能晚于今天'],
    [{ amount: 100, categoryId: 'c_nope', date: now.date, note: '' }, '分类不存在'],
    [{ amount: 100, categoryId: 'c_bob', date: now.date, note: '' }, '分类不存在'],
    [{ amount: 100, categoryId: 'c_food', date: now.date, note: '', time: '08:00' }, '不支持的字段'],
  ]) {
    const res = await request(`${baseUrl}/api/records/${r1.id}`, {
      method: 'PUT',
      token: aliceToken,
      body,
    })
    assert.equal(res.status, 400)
    assert.equal(res.body.error.code, 'VALIDATION_ERROR')
    assert.match(res.body.error.message, new RegExp(expectedMessage))
  }

  const missingUpdate = await request(`${baseUrl}/api/records/r_missing`, {
    method: 'PUT',
    token: aliceToken,
    body: { amount: 100, categoryId: 'c_food', date: now.date, note: '' },
  })
  assert.equal(missingUpdate.status, 404)

  const afterInvalid = await request(`${baseUrl}/api/records/${r1.id}`, { token: aliceToken })
  assert.equal(afterInvalid.body.data.record.amount, 4567)
})

test('删除账单：仅本人可删，列表与概览随之更新', async () => {
  const list = await request(`${baseUrl}/api/records?month=${now.month}`, { token: aliceToken })
  const emojiRecord = list.body.data.records.find((record) => record.amount === 100)
  assert.ok(emojiRecord)

  const bobDelete = await request(`${baseUrl}/api/records/${emojiRecord.id}`, {
    method: 'DELETE',
    token: bobToken,
  })
  assert.equal(bobDelete.status, 404)

  const deleted = await request(`${baseUrl}/api/records/${emojiRecord.id}`, {
    method: 'DELETE',
    token: aliceToken,
  })
  assert.equal(deleted.status, 200)
  assert.deepEqual(deleted.body.data, { id: emojiRecord.id })

  const again = await request(`${baseUrl}/api/records/${emojiRecord.id}`, {
    method: 'DELETE',
    token: aliceToken,
  })
  assert.equal(again.status, 404)

  const current = await request(`${baseUrl}/api/records?month=${now.month}`, { token: aliceToken })
  assert.equal(current.body.data.records.length, 2)
  assert.deepEqual(current.body.data.summary, {
    totalCents: 4967,
    count: 2,
    todayTotalCents: 4967,
  })
})

test('统计接口：上个月 fixture 的分类占比、日均、最高单日与每日趋势', async () => {
  // 上个月固定 fixture：总额 38560 分，共 6 笔；day10 与 day25 并列最高，按较晚日期取 day25
  const fixtures = [
    { amount: 3200, categoryId: 'c_food', date: monthDate(prevMonth, 5) },
    { amount: 400, categoryId: 'c_transport', date: monthDate(prevMonth, 5) },
    { amount: 8900, categoryId: 'c_shopping', date: monthDate(prevMonth, 10) },
    { amount: 6330, categoryId: 'c_medical', date: monthDate(prevMonth, 10) },
    { amount: 4500, categoryId: 'c_entertainment', date: monthDate(prevMonth, 20) },
    { amount: 15230, categoryId: 'c_gifts', date: monthDate(prevMonth, 25) },
  ]
  for (const fixture of fixtures) {
    const res = await postRecord(statsToken, { ...fixture, note: '' })
    assert.equal(res.status, 201)
  }

  const res = await request(`${baseUrl}/api/stats?month=${prevMonth}`, { token: statsToken })
  assert.equal(res.status, 200)
  const data = res.body.data

  assert.equal(data.month, prevMonth)
  assert.equal(data.isCurrentMonth, false)
  assert.equal(data.daysInMonth, prevMonthDays)
  assert.deepEqual(data.summary, {
    totalCents: 38560,
    count: 6,
    avgCents: Math.round(38560 / prevMonthDays),
    todayTotalCents: 0,
    maxDay: { date: monthDate(prevMonth, 25), totalCents: 15230 },
  })

  assert.deepEqual(
    data.categories.map((row) => [row.category.id, row.totalCents]),
    [
      ['c_gifts', 15230],
      ['c_shopping', 8900],
      ['c_medical', 6330],
      ['c_entertainment', 4500],
      ['c_food', 3200],
      ['c_transport', 400],
    ],
  )
  assert.equal(data.categories[0].category.name, '人情')
  assert.ok(Math.abs(data.categories[0].percentage - (15230 / 38560) * 100) < 1e-9)
  const percentageSum = data.categories.reduce((sum, row) => sum + row.percentage, 0)
  assert.ok(Math.abs(percentageSum - 100) < 1e-9)

  assert.equal(data.dailyTrend.length, prevMonthDays)
  data.dailyTrend.forEach((item, index) => {
    assert.equal(item.day, index + 1)
    assert.equal(item.date, monthDate(prevMonth, index + 1))
  })
  const byDay = new Map(data.dailyTrend.map((item) => [item.day, item.totalCents]))
  assert.equal(byDay.get(1), 0)
  assert.equal(byDay.get(5), 3600)
  assert.equal(byDay.get(10), 15230)
  assert.equal(byDay.get(20), 4500)
  assert.equal(byDay.get(25), 15230)
  assert.equal(
    data.dailyTrend.reduce((sum, item) => sum + item.totalCents, 0),
    38560,
  )
})

test('统计接口：当前月按已过天数算日均，空月份返回空结构，用户之间互不影响', async () => {
  const emptyCurrent = await request(`${baseUrl}/api/stats`, { token: statsToken })
  assert.equal(emptyCurrent.status, 200)
  assert.equal(emptyCurrent.body.data.month, now.month)
  assert.equal(emptyCurrent.body.data.isCurrentMonth, true)
  assert.deepEqual(emptyCurrent.body.data.summary, {
    totalCents: 0,
    count: 0,
    avgCents: 0,
    todayTotalCents: 0,
    maxDay: null,
  })
  assert.deepEqual(emptyCurrent.body.data.categories, [])
  assert.equal(emptyCurrent.body.data.dailyTrend.length, daysInMonth(now.month))
  assert.ok(emptyCurrent.body.data.dailyTrend.every((item) => item.totalCents === 0))

  for (const fixture of [
    { amount: 3200, categoryId: 'c_food', date: now.date },
    { amount: 400, categoryId: 'c_transport', date: now.date },
  ]) {
    const created = await postRecord(statsToken, { ...fixture, note: '' })
    assert.equal(created.status, 201)
  }

  const current = await request(`${baseUrl}/api/stats?month=${now.month}`, { token: statsToken })
  assert.equal(current.status, 200)
  assert.deepEqual(current.body.data.summary, {
    totalCents: 3600,
    count: 2,
    avgCents: Math.round(3600 / now.day),
    todayTotalCents: 3600,
    maxDay: { date: now.date, totalCents: 3600 },
  })
  assert.deepEqual(
    current.body.data.categories.map((row) => [row.category.id, row.totalCents]),
    [
      ['c_food', 3200],
      ['c_transport', 400],
    ],
  )
  assert.ok(Math.abs(current.body.data.categories[0].percentage - 88.88888888888889) < 1e-9)

  const emptyPast = await request(`${baseUrl}/api/stats?month=${prevPrevMonth}`, {
    token: statsToken,
  })
  assert.equal(emptyPast.status, 200)
  assert.equal(emptyPast.body.data.summary.totalCents, 0)
  assert.equal(emptyPast.body.data.dailyTrend.length, daysInMonth(prevPrevMonth))
  assert.equal(emptyPast.body.data.isCurrentMonth, false)

  // bob 没有上个月的账单，看不到 statsUser 的数据
  const bobPrev = await request(`${baseUrl}/api/stats?month=${prevMonth}`, { token: bobToken })
  assert.equal(bobPrev.status, 200)
  assert.equal(bobPrev.body.data.summary.totalCents, 0)
  assert.equal(bobPrev.body.data.summary.count, 0)

  for (const badMonth of ['2026-13', '2026-1', 'abc', shiftMonth(now.month, 1), '1999-12']) {
    const bad = await request(`${baseUrl}/api/stats?month=${encodeURIComponent(badMonth)}`, {
      token: statsToken,
    })
    assert.equal(bad.status, 400, `month=${badMonth}`)
    assert.equal(bad.body.error.code, 'VALIDATION_ERROR')
  }
})

test('CORS 预检允许 PUT / DELETE 与 Authorization 头', async () => {
  const origin = baseConfig.corsOrigins[0]
  const res = await fetch(`${baseUrl}/api/records/r_test`, {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'PUT',
      'Access-Control-Request-Headers': 'authorization,content-type',
    },
  })
  assert.equal(res.status, 204)
  assert.equal(res.headers.get('access-control-allow-origin'), origin)
  assert.match(res.headers.get('access-control-allow-methods') ?? '', /PUT/)
  assert.match(res.headers.get('access-control-allow-methods') ?? '', /DELETE/)
  assert.match(res.headers.get('access-control-allow-headers') ?? '', /authorization/i)
})
