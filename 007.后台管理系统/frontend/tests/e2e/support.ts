import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import mysql from 'mysql2/promise'
import { hash } from 'bcryptjs'

const BACKEND_ENV_PATH = fileURLToPath(new URL('../../../backend/.env', import.meta.url))

function parseEnvFile(text: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf('=')
    if (index === -1) continue
    const key = trimmed.slice(0, index).trim()
    let value = trimmed.slice(index + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    result[key] = value
  }
  return result
}

function resolveDbConfig() {
  let fileEnv: Record<string, string> = {}
  try {
    fileEnv = parseEnvFile(readFileSync(BACKEND_ENV_PATH, 'utf8'))
  } catch {
    /* 没有 .env 时仅依赖环境变量 */
  }
  const pick = (key: string, fallback: string): string => process.env[key] ?? fileEnv[key] ?? fallback
  return {
    host: pick('DB_HOST', '127.0.0.1'),
    port: Number(pick('DB_PORT', '3306')),
    user: pick('DB_USER', 'root'),
    password: pick('DB_PASSWORD', ''),
    database: pick('DB_NAME', 'ledger_admin'),
  }
}

export function todayInZone(timeZone = 'Asia/Shanghai'): string {
  const parts: Record<string, string> = {}
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  for (const part of formatter.formatToParts(new Date())) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const value = new Date(Date.UTC(year!, month! - 1, day! + days))
  return value.toISOString().slice(0, 10)
}

function toUtcSql(date: Date): string {
  return date.toISOString().replace('T', ' ').replace('Z', '')
}

export interface E2eFixtures {
  run: string
  password: string
  admins: {
    super: { id: string; username: string; displayName: string }
    analyst: { id: string; username: string; displayName: string }
    viewer: { id: string; username: string; displayName: string }
  }
  user: {
    id: string
    account: string
    customCategoryId: string
    customCategoryName: string
    notes: {
      big: string
      metro: string
      gift: string
      history: string
      older: string
    }
    totals: {
      allTimeCents: number
      allTimeCount: number
      foodCents: number
      customCents: number
      transportCents: number
      range5dCents: number
      range5dCount: number
    }
  }
  createdAdminUsername: string
  revokeAdminSessions(adminId: string): Promise<void>
  cleanup(): Promise<void>
}

/**
 * 创建一次端到端测试运行所需的后台管理员与 C 端测试数据。
 * 清理时按 e2e_ 前缀和测试用户 ID 精确删除，不影响已有 demo 数据。
 */
export async function createE2eFixtures(): Promise<E2eFixtures> {
  const db = resolveDbConfig()
  const conn = await mysql.createConnection({
    host: db.host,
    port: db.port,
    user: db.user,
    password: db.password,
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: true,
    charset: 'UTF8MB4_GENERAL_CI',
  })
  await conn.query("SET time_zone = '+00:00'")

  const run = randomBytes(4).toString('hex')
  const password = `E2ePass@${run}`
  const passwordHash = await hash(password, 4)

  async function roleId(code: string): Promise<number> {
    const [rows] = await conn.execute(
      'SELECT id FROM `ledger_admin`.`admin_roles` WHERE code = ? LIMIT 1',
      [code],
    )
    const row = (rows as Array<{ id: number }>)[0]
    if (!row) throw new Error(`缺少后台角色：${code}`)
    return row.id
  }

  async function insertAdmin(username: string, displayName: string, roleCode: string) {
    const [result] = await conn.execute(
      `INSERT INTO \`ledger_admin\`.\`admin_users\`
         (username, password_hash, display_name, role_id, status, password_changed_at)
       VALUES (?, ?, ?, ?, 'ACTIVE', UTC_TIMESTAMP(3))`,
      [username, passwordHash, displayName, await roleId(roleCode)],
    )
    const insertId = (result as { insertId: number }).insertId
    return { id: String(insertId), username, displayName }
  }

  const admins = {
    super: await insertAdmin(`e2e_super_${run}`, 'E2E超管', 'SUPER_ADMIN'),
    analyst: await insertAdmin(`e2e_analyst_${run}`, 'E2E分析员', 'ANALYST'),
    viewer: await insertAdmin(`e2e_viewer_${run}`, 'E2E查看者', 'VIEWER'),
  }

  const account = `e2e_u_${run}`
  const now = new Date()
  const userCreatedAt = new Date(now.getTime() - 5 * 60 * 1000)
  const [userResult] = await conn.execute(
    `INSERT INTO \`ledger\`.\`users\`
       (account, password_hash, last_login_at, created_at, updated_at)
     VALUES (?, 'e2e-fixture-password-hash-placeholder', ?, ?, ?)`,
    [account, toUtcSql(now), toUtcSql(userCreatedAt), toUtcSql(now)],
  )
  const userId = String((userResult as { insertId: number }).insertId)

  const customCategoryId = `c_e2e_${run}`
  const customCategoryName = '测试分类'
  const categories: Array<[string, string, string, string, number, number]> = [
    ['c_food', '餐饮', '🍜', '#DB4241', 1, 1],
    ['c_transport', '交通', '🚌', '#288DD4', 2, 1],
    ['c_other', '其他', '📦', '#8A9099', 3, 1],
    [customCategoryId, customCategoryName, '🎁', '#7D5EE0', 4, 0],
  ]
  for (const [id, name, icon, color, sortOrder, isPreset] of categories) {
    await conn.execute(
      `INSERT INTO \`ledger\`.\`categories\`
         (user_id, id, name, icon, color, sort_order, is_preset, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        id,
        name,
        icon,
        color,
        sortOrder,
        isPreset,
        toUtcSql(userCreatedAt),
        toUtcSql(userCreatedAt),
      ],
    )
  }

  await conn.execute(
    `INSERT INTO \`ledger\`.\`user_settings\`
       (user_id, last_category_id, last_payment, last_backup_at, created_at, updated_at)
     VALUES (?, 'c_food', 'alipay', '2026-12-20 04:00:00.000', ?, ?)`,
    [userId, toUtcSql(userCreatedAt), toUtcSql(now)],
  )

  const today = todayInZone()
  const notes = {
    big: `E2E 大餐 ${run}`,
    metro: `E2E 地铁 ${run}`,
    gift: `E2E 礼物 ${run}`,
    history: `E2E 历史 ${run}`,
    older: `E2E 更早 ${run}`,
  }
  const records = [
    { suffix: 1, amount: 9_999_900, categoryId: 'c_food', spendDate: today, time: '12:00:00', note: notes.big, payment: null },
    { suffix: 2, amount: 12_300, categoryId: 'c_transport', spendDate: today, time: '18:30:00', note: notes.metro, payment: 'alipay' },
    { suffix: 3, amount: 45_600, categoryId: customCategoryId, spendDate: shiftDate(today, -2), time: '09:15:00', note: notes.gift, payment: null },
    { suffix: 4, amount: 30_000, categoryId: 'c_food', spendDate: shiftDate(today, -10), time: '20:00:00', note: notes.history, payment: null },
    { suffix: 5, amount: 60_000, categoryId: 'c_food', spendDate: shiftDate(today, -60), time: '08:00:00', note: notes.older, payment: null },
  ]
  for (const [index, record] of records.entries()) {
    const createdAt = new Date(now.getTime() - index * 1000)
    await conn.execute(
      `INSERT INTO \`ledger\`.\`records\`
         (user_id, id, amount, category_id, spend_date, record_time, note, payment, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        `r_e2e_${run}_${record.suffix}`,
        record.amount,
        record.categoryId,
        record.spendDate,
        record.time,
        record.note,
        record.payment,
        toUtcSql(createdAt),
        toUtcSql(createdAt),
      ],
    )
  }

  const createdAdminUsername = `e2e_new_${run}`

  async function cleanup(): Promise<void> {
    // 审计日志只追加，测试清理时先按 e2e_ 前缀删除（不影响真实管理员日志）
    await conn.execute(
      `DELETE FROM \`ledger_admin\`.\`admin_audit_logs\` WHERE LEFT(admin_username, 4) = 'e2e_'`,
    )
    // admin_sessions 随 admin_users 级联删除；e2e_new_ 为 UI 用例创建的管理员
    await conn.execute(`DELETE FROM \`ledger_admin\`.\`admin_users\` WHERE LEFT(username, 4) = 'e2e_'`)
    await conn.execute('DELETE FROM `ledger`.`records` WHERE user_id = ?', [userId])
    await conn.execute('DELETE FROM `ledger`.`user_settings` WHERE user_id = ?', [userId])
    await conn.execute('DELETE FROM `ledger`.`categories` WHERE user_id = ?', [userId])
    await conn.execute('DELETE FROM `ledger`.`users` WHERE id = ?', [userId])
    await conn.end()
  }

  return {
    run,
    password,
    admins,
    user: {
      id: userId,
      account,
      customCategoryId,
      customCategoryName,
      notes,
      totals: {
        allTimeCents: 10_147_800,
        allTimeCount: 5,
        foodCents: 10_089_900,
        customCents: 45_600,
        transportCents: 12_300,
        range5dCents: 10_057_800,
        range5dCount: 3,
      },
    },
    createdAdminUsername,
    async revokeAdminSessions(adminId: string): Promise<void> {
      await conn.execute(
        `UPDATE \`ledger_admin\`.\`admin_sessions\`
            SET revoked_at = UTC_TIMESTAMP(3)
          WHERE admin_user_id = ? AND revoked_at IS NULL`,
        [adminId],
      )
    },
    cleanup,
  }
}

export const NAV_PATHS: Record<string, string> = {
  dashboard: '/dashboard',
  analytics: '/analytics',
  users: '/users',
  records: '/records',
  categories: '/categories',
  admins: '/system/admins',
  'audit-logs': '/system/audit-logs',
}

export async function loginAs(page: Page, username: string, password: string): Promise<void> {
  await page.goto('/#/login')
  await expect(page.getByRole('heading', { name: '欢迎回来' })).toBeVisible()
  await page.getByTestId('login-username').fill(username)
  await page.getByTestId('login-password').fill(password)
  await page.getByTestId('login-submit').click()
  await expect(page).toHaveURL(/#\/(dashboard|users|analytics|records|categories|system)/)
  await expect(page.getByTestId('logout-button')).toBeVisible()
}

export async function gotoNav(page: Page, name: keyof typeof NAV_PATHS | string): Promise<void> {
  const path = NAV_PATHS[name]
  if (!path) throw new Error(`未知导航：${name}`)
  const link = page.getByTestId(`nav-${name}`)
  await Promise.all([
    page.waitForURL(new RegExp(`#${path.replace('/', '\\/')}(\\?.*)?$`)),
    link.click(),
  ])
}
