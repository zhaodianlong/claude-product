import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import mysql from 'mysql2/promise'

export const BACKEND_URL = process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:3100'
export const DEMO_ACCOUNT = 'demo'
export const DEMO_PASSWORD = 'demo123456'

export { expect }

export interface SeededSession {
  token: string
  expiresAt: string
  user: { id: string; account: string; lastLoginAt?: string | null }
}

export interface TestUser {
  id: string
  account: string
  password: string
}

type DbConnection = Awaited<ReturnType<typeof mysql.createConnection>>

function readBackendDbConfig() {
  // 测试后端是 006.Java后端；若其 .env 不存在则回退读取旧 Node 后端配置
  const candidates = [
    fileURLToPath(new URL('../../../006.Java后端/.env', import.meta.url)),
    fileURLToPath(new URL('../../../backend/.env', import.meta.url)),
  ]
  const envPath = candidates.find((candidate) => existsSync(candidate))
  if (!envPath) {
    throw new Error('找不到 006.Java后端/.env（或 backend/.env），无法准备端到端测试用户')
  }
  const values: Record<string, string> = {}
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line)
    if (match && !line.trim().startsWith('#')) {
      values[match[1]!] = match[2]!.trim().replace(/^['"]|['"]$/g, '')
    }
  }
  return {
    host: values.DB_HOST ?? '127.0.0.1',
    port: Number(values.DB_PORT ?? '3306'),
    user: values.DB_USER ?? 'root',
    password: values.DB_PASSWORD ?? '',
    database: values.DB_NAME ?? 'ledger',
  }
}

async function withDb<T>(work: (connection: DbConnection) => Promise<T>): Promise<T> {
  const connection = await mysql.createConnection({
    ...readBackendDbConfig(),
    charset: 'UTF8MB4_GENERAL_CI',
    timezone: 'Z',
  })
  try {
    return await work(connection)
  } finally {
    await connection.end()
  }
}

/**
 * 每个端到端用例独立创建一个后端测试用户：
 * 从 demo 复制 bcrypt 哈希与 14 个预设分类，测试结束按外键顺序删除，互不污染。
 */
export async function createTestUser(): Promise<TestUser> {
  const account = `e2e_${randomUUID().slice(0, 12).replace(/-/g, '')}`
  return withDb(async (connection) => {
    const [created] = await connection.execute(
      `INSERT INTO users (account, password_hash)
       SELECT ?, password_hash FROM users WHERE account = ?`,
      [account, DEMO_ACCOUNT],
    )
    const header = created as { affectedRows?: number; insertId?: number }
    if (header.affectedRows !== 1 || !header.insertId) {
      throw new Error('无法创建端到端测试用户：请确认 ledger.users 中存在 demo 账号（见 005.数据库脚本 与测试数据）')
    }
    const userId = String(header.insertId)
    await connection.execute(
      `INSERT INTO categories (user_id, id, name, icon, color, sort_order, is_preset)
       SELECT ?, id, name, icon, color, sort_order, is_preset
       FROM categories
       WHERE user_id = (SELECT id FROM users WHERE account = ?)`,
      [userId, DEMO_ACCOUNT],
    )
    await connection.execute(
      "INSERT INTO user_settings (user_id, last_category_id) VALUES (?, 'c_food')",
      [userId],
    )
    return { id: userId, account, password: DEMO_PASSWORD }
  })
}

export async function deleteTestUser(user: TestUser): Promise<void> {
  await withDb(async (connection) => {
    await connection.execute('DELETE FROM records WHERE user_id = ?', [user.id])
    await connection.execute('DELETE FROM user_settings WHERE user_id = ?', [user.id])
    await connection.execute('DELETE FROM categories WHERE user_id = ?', [user.id])
    await connection.execute('DELETE FROM users WHERE id = ?', [user.id])
  })
}

/** 通过后端真实登录接口换取 token */
export async function loginAs(
  request: APIRequestContext,
  account: string = DEMO_ACCOUNT,
  password: string = DEMO_PASSWORD,
): Promise<SeededSession> {
  const response = await request.post(`${BACKEND_URL}/api/auth/login`, {
    data: { account, password },
  })
  if (!response.ok()) {
    throw new Error(`测试登录失败：HTTP ${response.status()} ${await response.text()}`)
  }
  const body = (await response.json()) as { data: SeededSession }
  return { token: body.data.token, expiresAt: body.data.expiresAt, user: body.data.user }
}

/** 兼容旧测试：使用 demo 账号登录换取会话 */
export function getLoginSession(request: APIRequestContext): Promise<SeededSession> {
  return loginAs(request, DEMO_ACCOUNT, DEMO_PASSWORD)
}

/** 通过接口直接写一笔后端账单（准备测试数据用） */
export async function createBackendRecord(
  request: APIRequestContext,
  token: string,
  record: { amount: number; categoryId?: string; date: string; note?: string },
): Promise<{ id: string }> {
  const response = await request.post(`${BACKEND_URL}/api/records`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      amount: record.amount,
      categoryId: record.categoryId ?? 'c_food',
      date: record.date,
      note: record.note ?? '',
    },
  })
  if (!response.ok()) {
    throw new Error(`创建测试账单失败：HTTP ${response.status()} ${await response.text()}`)
  }
  const body = (await response.json()) as { data: { record: { id: string } } }
  return body.data.record
}

/** 在每个页面脚本执行前写入登录态（sessionStorage） */
export async function addSessionInitScript(page: Page, session: SeededSession): Promise<void> {
  const sessionValue = JSON.stringify(session)
  await page.addInitScript((value: string) => {
    window.sessionStorage.setItem('ledger.v1.session', value)
  }, sessionValue)
}

/** 通过登录页完成真实登录 */
export async function login(
  page: Page,
  account: string = DEMO_ACCOUNT,
  password: string = DEMO_PASSWORD,
): Promise<void> {
  await page.goto('/#/login')
  await page.locator('#input-account').fill(account)
  await page.locator('#input-password').fill(password)
  await page.getByRole('button', { name: '登 录' }).click()
  await expect(page).toHaveURL(/#\/bills$/)
}

export function tab(page: Page, name: '账单' | '统计' | '我的') {
  return page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('link', { name, exact: true })
}

/**
 * testUser：每个用例独享的后端账号，结束后清理；
 * session：用该账号调用登录接口得到的会话，可直接种入 sessionStorage。
 */
export const test = base.extend<{ testUser: TestUser; session: SeededSession }>({
  testUser: async ({}, use) => {
    const user = await createTestUser()
    try {
      await use(user)
    } finally {
      await deleteTestUser(user)
    }
  },
  session: async ({ testUser, request }, use) => {
    await use(await loginAs(request, testUser.account, testUser.password))
  },
})
