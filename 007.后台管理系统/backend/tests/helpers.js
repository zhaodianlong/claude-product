import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mysql from 'mysql2/promise'
import { hash } from 'bcryptjs'

const ENV_PATH = fileURLToPath(new URL('../.env', import.meta.url))

export function loadTestConfig() {
  dotenv.config({ path: ENV_PATH })
  // 测试里会多次登录不同角色；放宽内存限流，避免用例之间互相触发 429
  process.env.NODE_ENV = 'test'
  process.env.LOGIN_RATE_LIMIT_MAX = '10000'
  return process.env
}

export function createFixtureConnection(db) {
  return mysql.createConnection({
    host: db.host,
    port: db.port,
    user: db.user,
    password: db.password,
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: true,
    charset: 'UTF8MB4_GENERAL_CI',
  })
}

export function runId() {
  return randomBytes(4).toString('hex')
}

/**
 * 为一次测试运行创建独立的临时管理员与 C 端用户/分类/账单数据。
 * 所有 C 端测试数据使用 2001-03 的历史日期，避免与现有 2026 年示例数据混在一起。
 */
export async function createFixtures(conn, config) {
  const run = runId()
  const timestamp = `${Date.now()}`
  const password = 'TestPass@12345'
  const passwordHash = await hash(password, 4)
  const createdAdminIds = []
  const testAdminUsernames = []

  async function insertAdmin(username, roleCode, { displayName = null, status = 'ACTIVE' } = {}) {
    const [roleRows] = await conn.execute(
      'SELECT id FROM `ledger_admin`.`admin_roles` WHERE code = ? LIMIT 1',
      [roleCode],
    )
    if (!roleRows[0]) throw new Error(`测试角色不存在：${roleCode}`)
    const [result] = await conn.execute(
      `INSERT INTO \`ledger_admin\`.\`admin_users\`
         (username, password_hash, display_name, role_id, status, password_changed_at)
       VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
      [username, passwordHash, displayName, roleRows[0].id, status],
    )
    const id = String(result.insertId)
    createdAdminIds.push(id)
    testAdminUsernames.push(username)
    return id
  }

  const usernames = {
    super: `t_super_${run}`,
    analyst: `t_analyst_${run}`,
    viewer: `t_viewer_${run}`,
    disabled: `t_disabled_${run}`,
    unknown: `t_unknown_${run}`,
    lock: `t_lock_${run}`,
  }

  const adminIds = {
    super: await insertAdmin(usernames.super, 'SUPER_ADMIN', { displayName: '测试超管' }),
    analyst: await insertAdmin(usernames.analyst, 'ANALYST', { displayName: '测试分析员' }),
    viewer: await insertAdmin(usernames.viewer, 'VIEWER', { displayName: '测试查看者' }),
    disabled: await insertAdmin(usernames.disabled, 'VIEWER', {
      displayName: '测试禁用账号',
      status: 'DISABLED',
    }),
    lock: await insertAdmin(usernames.lock, 'VIEWER', { displayName: '测试锁定账号' }),
  }

  // 基线用户数（C 端测试用户插入前）
  const [baselineRows] = await conn.execute('SELECT COUNT(*) AS cnt FROM `ledger_admin`.`v_ledger_users`')
  const baselineTotalUsers = Number(baselineRows[0].cnt)

  // 两个 C 端测试用户：A 有分类/设置/账单，B 无账单且从未登录
  const fixtureHash = 'fixture-password-hash-placeholder-0000000000'
  const accountA = `at_${run}_a`
  const accountB = `at_${run}_b`

  const [userAResult] = await conn.execute(
    `INSERT INTO \`ledger\`.\`users\` (account, password_hash, last_login_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)`,
    [
      accountA,
      fixtureHash,
      '2001-03-06 03:00:00.000',
      '2001-03-02 02:00:00.000',
      '2001-03-06 03:00:00.000',
    ],
  )
  const userAId = String(userAResult.insertId)

  const [userBResult] = await conn.execute(
    `INSERT INTO \`ledger\`.\`users\` (account, password_hash, last_login_at, created_at, updated_at)
     VALUES (?, ?, NULL, ?, ?)`,
    [accountB, fixtureHash, '2001-03-03 02:00:00.000', '2001-03-03 02:00:00.000'],
  )
  const userBId = String(userBResult.insertId)

  const customCategoryId = `c_${run}`
  const categories = [
    ['c_food', '餐饮', '🍜', '#DB4241', 1, true],
    ['c_transport', '交通', '🚌', '#288DD4', 2, true],
    ['c_other', '其他', '📦', '#8A9099', 3, true],
    [customCategoryId, '购物', '🛍️', '#7D5EE0', 4, false],
  ]
  for (const [id, name, icon, color, sortOrder, isPreset] of categories) {
    await conn.execute(
      `INSERT INTO \`ledger\`.\`categories\`
         (user_id, id, name, icon, color, sort_order, is_preset, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '2001-03-02 02:05:00.000', '2001-03-02 02:05:00.000')`,
      [userAId, id, name, icon, color, sortOrder, isPreset ? 1 : 0],
    )
  }

  await conn.execute(
    `INSERT INTO \`ledger\`.\`user_settings\`
       (user_id, last_category_id, last_payment, last_backup_at, created_at, updated_at)
     VALUES (?, 'c_food', 'wechat', '2001-03-10 06:30:00.000',
             '2001-03-02 02:05:00.000', '2001-03-10 06:30:00.000')`,
    [userAId],
  )

  const records = [
    {
      id: `r_${run}_1`,
      amount: 12000,
      categoryId: 'c_food',
      spendDate: '2001-03-05',
      recordTime: '12:00:00',
      note: '测试午餐',
      payment: null,
      createdAt: '2001-03-05 04:10:00.000',
    },
    {
      id: `r_${run}_2`,
      amount: 3000,
      categoryId: 'c_transport',
      spendDate: '2001-03-05',
      recordTime: '18:30:00',
      note: '地铁',
      payment: 'alipay',
      createdAt: '2001-03-05 10:35:00.000',
    },
    {
      id: `r_${run}_3`,
      amount: 50000,
      categoryId: 'c_food',
      spendDate: '2001-03-07',
      recordTime: '09:15:00',
      note: '聚餐',
      payment: null,
      createdAt: '2001-03-07 01:20:00.000',
    },
    {
      id: `r_${run}_4`,
      amount: 20000,
      categoryId: customCategoryId,
      spendDate: '2001-03-15',
      recordTime: '20:00:00',
      note: '测试购物',
      payment: null,
      createdAt: '2001-03-15 12:05:00.000',
    },
    {
      id: `r_${run}_5`,
      amount: 80000,
      categoryId: 'c_food',
      spendDate: '2001-01-20',
      recordTime: '08:00:00',
      note: '历史支出',
      payment: null,
      createdAt: '2001-01-20 00:05:00.000',
    },
  ]
  for (const record of records) {
    await conn.execute(
      `INSERT INTO \`ledger\`.\`records\`
         (user_id, id, amount, category_id, spend_date, record_time, note, payment, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userAId,
        record.id,
        record.amount,
        record.categoryId,
        record.spendDate,
        record.recordTime,
        record.note,
        record.payment,
        record.createdAt,
        record.createdAt,
      ],
    )
  }

  return {
    run,
    timestamp,
    password,
    usernames,
    testAdminUsernames,
    createdAdminIds,
    adminIds,
    baselineTotalUsers,
    accountA,
    accountB,
    userAId,
    userBId,
    customCategoryId,
    recordIds: records.map((record) => record.id),
    records,
    async cleanup() {
      if (testAdminUsernames.length > 0) {
        const placeholders = testAdminUsernames.map(() => '?').join(', ')
        await conn.execute(
          `DELETE FROM \`ledger_admin\`.\`admin_audit_logs\`
            WHERE admin_username IN (${placeholders})`,
          testAdminUsernames,
        )
      }
      if (createdAdminIds.length > 0) {
        const placeholders = createdAdminIds.map(() => '?').join(', ')
        await conn.execute(
          `DELETE FROM \`ledger_admin\`.\`admin_audit_logs\`
            WHERE admin_user_id IN (${placeholders})`,
          createdAdminIds,
        )
        // admin_sessions 随 admin_users 级联删除
        await conn.execute(
          `DELETE FROM \`ledger_admin\`.\`admin_users\` WHERE id IN (${placeholders})`,
          createdAdminIds,
        )
      }
      for (const userId of [userAId, userBId]) {
        await conn.execute('DELETE FROM `ledger`.`records` WHERE user_id = ?', [userId])
        await conn.execute('DELETE FROM `ledger`.`user_settings` WHERE user_id = ?', [userId])
        await conn.execute('DELETE FROM `ledger`.`categories` WHERE user_id = ?', [userId])
        await conn.execute('DELETE FROM `ledger`.`users` WHERE id = ?', [userId])
      }
    },
  }
}

export function todayInZone(timezone = 'Asia/Shanghai') {
  const parts = {}
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  for (const part of formatter.formatToParts(new Date())) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function shiftDate(date, days) {
  const [year, month, day] = date.split('-').map(Number)
  const value = new Date(Date.UTC(year, month - 1, day + days))
  return value.toISOString().slice(0, 10)
}
