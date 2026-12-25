import { type Page } from '@playwright/test'
import { test, expect, createBackendRecord, type SeededSession } from './support'

const WIDTHS = [320, 390, 430, 768, 1280]
const HEIGHT = 844

const CATEGORIES = [
  { id: 'c_food', name: '餐饮', icon: '🍜', color: '#DB4241', order: 1, preset: true },
  { id: 'c_grocery', name: '买菜', icon: '🥬', color: '#269E5F', order: 2, preset: true },
  { id: 'c_transport', name: '交通', icon: '🚌', color: '#288DD4', order: 3, preset: true },
  { id: 'c_shopping', name: '购物', icon: '🛒', color: '#CA4BB5', order: 4, preset: true },
  { id: 'c_housing', name: '居住', icon: '🏠', color: '#7D5EE0', order: 5, preset: true },
  { id: 'c_utilities', name: '水电燃气', icon: '💡', color: '#B38F12', order: 6, preset: true },
  { id: 'c_telecom', name: '通讯', icon: '📱', color: '#1397A3', order: 7, preset: true },
  { id: 'c_medical', name: '医疗', icon: '💊', color: '#DB4241', order: 8, preset: true },
  { id: 'c_study', name: '学习', icon: '📚', color: '#288DD4', order: 9, preset: true },
  { id: 'c_entertainment', name: '娱乐', icon: '🎮', color: '#DC701C', order: 10, preset: true },
  { id: 'c_fashion', name: '服饰美容', icon: '👗', color: '#CA4BB5', order: 11, preset: true },
  { id: 'c_gifts', name: '人情', icon: '🎁', color: '#DC701C', order: 12, preset: true },
  { id: 'c_pet', name: '宠物', icon: '🐾', color: '#269E5F', order: 13, preset: true },
  { id: 'c_other', name: '其他', icon: '📦', color: '#8A9099', order: 14, preset: true },
]

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function seedData(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth() + 1
  const today = now.getDate()
  const date = (day: number): string => `${y}-${pad(m)}-${pad(Math.min(day, today))}`
  const iso = now.toISOString()
  const records = [
    { id: 'r_1', amount: 3200, categoryId: 'c_food', date: date(today), time: '12:30', note: '午餐 牛肉面', createdAt: iso, updatedAt: iso },
    { id: 'r_2', amount: 400, categoryId: 'c_transport', date: date(today), time: '08:45', note: '地铁', createdAt: iso, updatedAt: iso },
    { id: 'r_3', amount: 8900, categoryId: 'c_shopping', date: date(1), time: '19:00', note: '超市日用品', createdAt: iso, updatedAt: iso },
    { id: 'r_4', amount: 6330, categoryId: 'c_medical', date: date(1), time: '14:15', note: '维生素片', createdAt: iso, updatedAt: iso },
    { id: 'r_5', amount: 4500, categoryId: 'c_entertainment', date: date(2), time: '20:00', note: '', createdAt: iso, updatedAt: iso },
    { id: 'r_6', amount: 2800, categoryId: 'c_food', date: date(2), time: '15:10', note: '下午茶 拿铁', createdAt: iso, updatedAt: iso },
  ]
  return JSON.stringify({
    schemaVersion: 1,
    records,
    categories: CATEGORIES,
    settings: { lastCategoryId: 'c_food', lastPayment: null, lastBackupAt: null },
  })
}

async function seed(page: Page, session: SeededSession): Promise<void> {
  const data = seedData()
  const sessionValue = JSON.stringify(session)
  await page.addInitScript(
    ({ dataValue, sessionValue: sessionJson }) => {
      window.localStorage.setItem('ledger.v1.data', dataValue)
      window.localStorage.removeItem('ledger.v1.session')
      window.sessionStorage.setItem('ledger.v1.session', sessionJson)
    },
    { dataValue: data, sessionValue },
  )
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  )
}

test('登录页在 320–1280 宽度下无横向溢出', async ({ browser }) => {
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: HEIGHT }, locale: 'zh-CN' })
    const page = await context.newPage()
    await page.goto('/#/login')
    await expect(page.getByRole('heading', { name: '个人消费记账' })).toBeVisible()
    expect(await horizontalOverflow(page), `login @ ${width}`).toBeLessThanOrEqual(0)
    const box = await page.locator('main').boundingBox()
    expect(box!.width, `login width @ ${width}`).toBeLessThanOrEqual(480)
    await context.close()
  }
})

test('主要页面在 320–1280 宽度下无横向溢出，内容列居中且不超过 480px', async ({ page, session }) => {
  await seed(page, session)
  const routes = ['/bills', '/stats', '/me', '/me/categories', '/me/backup', '/me/about']
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: HEIGHT })
    for (const route of routes) {
      await page.goto(`/#${route}`)
      await page.waitForTimeout(120)
      expect(await horizontalOverflow(page), `${route} @ ${width}`).toBeLessThanOrEqual(0)
      const nav = await page.getByRole('navigation', { name: '主导航' }).boundingBox()
      expect(nav, `${route} nav @ ${width}`).not.toBeNull()
      expect(nav!.width).toBeLessThanOrEqual(480)
      const expectedX = Math.max(0, (width - 480) / 2)
      expect(Math.abs(nav!.x - expectedX), `${route} nav centered @ ${width}`).toBeLessThanOrEqual(1)
    }
  }
})

test('统计页与分类页滚动到底部时，FAB 不遮挡最后的内容', async ({ page, session, request }) => {
  await seed(page, session)
  const today = new Date()
  const dateStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
  // 统计页数据来自后端，先通过接口写入当月账单，保证柱状图有数据可点
  await createBackendRecord(request, session.token, {
    amount: 3200,
    categoryId: 'c_food',
    date: dateStr,
    note: '午餐',
  })
  await createBackendRecord(request, session.token, {
    amount: 8900,
    categoryId: 'c_shopping',
    date: dateStr,
    note: '购物',
  })
  await page.setViewportSize({ width: 390, height: HEIGHT })
  await page.goto('/#/stats')
  await page
    .locator('[role="group"][aria-label="每日支出柱状图"] button')
    .nth(today.getDate() - 1)
    .click()
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(200)
  const link = await page.getByRole('button', { name: /查看当日账单/ }).boundingBox()
  const fab = await page.locator('button[aria-label="记一笔"]').boundingBox()
  expect(overlaps(link!, fab!)).toBe(false)

  await page.goto('/#/me/categories')
  await page.waitForTimeout(200)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(200)
  const lastRow = await page.locator('main ul > li').last().boundingBox()
  const fab2 = await page.locator('button[aria-label="记一笔"]').boundingBox()
  expect(overlaps(lastRow!, fab2!)).toBe(false)
})

test('320px 宽度下记一笔与分类弹层完整落在视口内且可操作', async ({ page, session }) => {
  await seed(page, session)
  await page.setViewportSize({ width: 320, height: HEIGHT })
  await page.goto('/#/bills')
  await page.locator('button[aria-label="记一笔"]').click()
  const recordDialog = page.getByRole('dialog')
  await expect(recordDialog).toBeVisible()
  await expect(page.locator('#entry-amount')).toBeFocused()
  await page.waitForTimeout(350)
  const recordBox = (await recordDialog.boundingBox())!
  expect(recordBox.x).toBeGreaterThanOrEqual(-0.5)
  expect(recordBox.x + recordBox.width).toBeLessThanOrEqual(320.5)
  expect(recordBox.y).toBeGreaterThanOrEqual(-0.5)
  expect(recordBox.y + recordBox.height).toBeLessThanOrEqual(HEIGHT + 0.5)
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
  const saveBox = await recordDialog.getByRole('button', { name: '保 存' }).boundingBox()
  expect(saveBox!.x + saveBox!.width).toBeLessThanOrEqual(320)
  await page.locator('#entry-amount').fill('12.5')
  await recordDialog.getByRole('button', { name: '保 存' }).click()
  await expect(recordDialog).toBeHidden()

  await page.goto('/#/me/categories')
  await page.getByRole('button', { name: '新增' }).click()
  const catDialog = page.getByRole('dialog')
  await expect(catDialog).toBeVisible()
  await expect(page.locator('#category-name')).toBeFocused()
  await page.waitForTimeout(350)
  const catBox = (await catDialog.boundingBox())!
  expect(catBox.x + catBox.width).toBeLessThanOrEqual(320.5)
  expect(catBox.y + catBox.height).toBeLessThanOrEqual(HEIGHT + 0.5)
  const swatches = catDialog.locator('[role="group"][aria-label="选择图标底色"] button')
  await expect(swatches).toHaveCount(8)
  for (const box of await swatches.evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().toJSON()))) {
    expect(box.left).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(320)
  }
  const emojis = catDialog.locator('[role="group"][aria-label="选择分类图标"] button')
  await expect(emojis).toHaveCount(40)
  const lastEmoji = await emojis.last().boundingBox()
  expect(lastEmoji!.x + lastEmoji!.width).toBeLessThanOrEqual(320)
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
})
