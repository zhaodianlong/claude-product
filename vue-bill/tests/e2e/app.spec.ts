import { type Page } from '@playwright/test'
import { readFile, writeFile } from 'node:fs/promises'
import { DEMO_ACCOUNT, DEMO_PASSWORD, login, tab, test, expect } from './support'

const DATA_KEY = 'ledger.v1.data'

function localDateStr(date: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

function monthLabel(date: Date): string {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`
}

function previousMonthDate(today: Date, day = 15): { date: string; label: string } {
  const d = new Date(today.getFullYear(), today.getMonth() - 1, day)
  return { date: localDateStr(d), label: monthLabel(d) }
}

async function addRecord(
  page: Page,
  options: { amount: string; category?: string; note?: string; dateChip?: string },
): Promise<void> {
  await page.locator('button[aria-label="记一笔"]').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.locator('#entry-amount').fill(options.amount)
  if (options.note) await page.locator('#entry-note').fill(options.note)
  if (options.category) {
    await dialog.getByRole('button', { name: options.category, exact: true }).click()
  }
  if (options.dateChip) {
    await dialog.getByRole('button', { name: options.dateChip, exact: true }).click()
  }
  await dialog.getByRole('button', { name: '保 存' }).click()
  await expect(dialog).toBeHidden()
}

async function setSheetDate(page: Page, date: string): Promise<void> {
  await page.locator('input[type="date"]').evaluate((node, value) => {
    const input = node as HTMLInputElement
    input.value = value
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, date)
}

test('未登录被拦截，登录校验、刷新保持与退出登录', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/#\/login/)
  await expect(page.getByRole('heading', { name: '个人消费记账' })).toBeVisible()

  await page.getByRole('button', { name: '登 录' }).click()
  await expect(page.getByText('请输入账号', { exact: true })).toBeVisible()
  await expect(page.getByText('请输入密码', { exact: true })).toBeVisible()

  await page.locator('#input-account').fill(DEMO_ACCOUNT)
  await expect(page.getByText('请输入账号', { exact: true })).toBeHidden()

  await page.getByRole('button', { name: '显示密码' }).click()
  await expect(page.locator('#input-password')).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: '隐藏密码' }).click()
  await expect(page.locator('#input-password')).toHaveAttribute('type', 'password')

  await page.getByRole('button', { name: '忘记密码？' }).click()
  await expect(page.getByText('暂未开放自助找回密码，请联系管理员')).toBeVisible()

  // 密码错误时调用后端失败，停在登录页并显示后端返回的错误
  await page.locator('#input-password').fill('wrong-password')
  await page.getByRole('button', { name: '登 录' }).click()
  await expect(page.getByRole('alert')).toContainText('账号或密码错误')
  await expect(page).toHaveURL(/#\/login/)

  await page.locator('#input-password').fill(DEMO_PASSWORD)
  await page.getByRole('button', { name: '登 录' }).click()
  await expect(page).toHaveURL(/#\/bills$/)
  await expect(page.getByRole('heading', { name: monthLabel(new Date()) })).toBeVisible()

  await page.reload()
  await expect(page).toHaveURL(/#\/bills$/)

  await tab(page, '我的').click()
  await expect(page.getByText('当前账号', { exact: true }).locator('..')).toContainText(DEMO_ACCOUNT)
  await page.getByRole('button', { name: '退出登录' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('退出登录？')
  await dialog.getByRole('button', { name: '退出登录' }).click()
  await expect(page).toHaveURL(/#\/login/)

  await page.goto('/#/stats')
  await expect(page).toHaveURL(/#\/login/)
})

test('失效的本地令牌会被 /api/auth/me 拒绝并清除，回到登录页', async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.setItem(
      'ledger.v1.session',
      JSON.stringify({
        token: 'invalid.jwt.token',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        user: { id: '1', account: 'demo' },
      }),
    )
  })
  await page.goto('/#/bills')
  await expect(page).toHaveURL(/#\/login/)
  expect(await page.evaluate(() => window.sessionStorage.getItem('ledger.v1.session'))).toBeNull()
})

test('新增、丢弃确认、编辑、跨月提示、删除与刷新持久化', async ({ page, testUser }) => {
  await login(page, testUser.account)
  const today = new Date()
  const prev = previousMonthDate(today)

  await expect(page.getByText('本月还没有账单')).toBeVisible()
  await expect(page.getByText('¥ 0.00', { exact: true })).toBeVisible()

  await addRecord(page, { amount: '32', note: '午餐 牛肉面' })
  await expect(page.getByText('已记一笔 ¥32.00')).toBeVisible()
  await expect(page.getByText('共 1 笔 · 今日 ¥ 32.00')).toBeVisible()
  await expect(page.getByRole('button', { name: /午餐 牛肉面/ })).toContainText('-¥ 32.00')

  await page.reload()
  await expect(page.getByRole('button', { name: /午餐 牛肉面/ })).toBeVisible()
  await expect(page.getByText('共 1 笔 · 今日 ¥ 32.00')).toBeVisible()

  // 清空未保存的内容：关闭时需要确认
  await page.getByRole('button', { name: /午餐 牛肉面/ }).click()
  let sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { name: '编辑账单' })).toBeVisible()
  await expect(page.locator('#entry-amount')).toHaveValue('32.00')
  await page.locator('#entry-amount').fill('')
  await sheet.getByRole('button', { name: '关闭' }).click()
  let confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('放弃修改？')
  await confirm.getByRole('button', { name: '继续编辑' }).click()
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: '关闭' }).click()
  await confirm.getByRole('button', { name: '放弃' }).click()
  await expect(sheet).toBeHidden()

  // 编辑金额、分类和备注
  await page.getByRole('button', { name: /午餐 牛肉面/ }).click()
  sheet = page.getByRole('dialog')
  await page.locator('#entry-amount').fill('45.5')
  await page.locator('#entry-note').fill('打车回家')
  await sheet.getByRole('button', { name: '交通', exact: true }).click()
  await sheet.getByRole('button', { name: '保 存' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText('已保存', { exact: true })).toBeVisible()
  const editedRow = page.getByRole('button', { name: /打车回家/ })
  await expect(editedRow).toContainText('交通')
  await expect(editedRow).toContainText('-¥ 45.50')
  await expect(
    page.locator('section[aria-label="月度概览"]').getByText('¥ 45.50', { exact: true }),
  ).toBeVisible()

  // 改到上个月：不自动切月，提示月份；切过去可以看到
  await editedRow.click()
  sheet = page.getByRole('dialog')
  await setSheetDate(page, prev.date)
  await expect(sheet).toContainText(prev.label.replace('年', '年').replace('月', '月') + '15日')
  await sheet.getByRole('button', { name: '保 存' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText(`已保存，该账单已移至 ${prev.label}`)).toBeVisible()
  await expect(page.getByText('本月还没有账单')).toBeVisible()

  await page.getByRole('button', { name: '上个月' }).click()
  await expect(page.getByRole('heading', { name: prev.label })).toBeVisible()
  await expect(page.getByRole('button', { name: /打车回家/ })).toBeVisible()
  await page.getByRole('button', { name: '回到本月' }).click()
  await expect(page.getByRole('heading', { name: monthLabel(today) })).toBeVisible()

  // 新增一笔到上个月：不切月，提示带月份
  await page.locator('button[aria-label="记一笔"]').click()
  sheet = page.getByRole('dialog')
  await page.locator('#entry-amount').fill('12')
  await sheet.getByRole('button', { name: '购物', exact: true }).click()
  await setSheetDate(page, prev.date)
  await sheet.getByRole('button', { name: '保 存' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText(`已记一笔 ¥12.00（${prev.label}）`)).toBeVisible()
  await expect(page.getByText('本月还没有账单')).toBeVisible()

  // 删除上个月的账单，先取消一次再确认
  await page.getByRole('button', { name: '上个月' }).click()
  await page.getByRole('button', { name: /打车回家/ }).click()
  sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: '删除' }).click()
  confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('删除这笔 ¥45.50 的账单？')
  await confirm.getByRole('button', { name: '取消' }).click()
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: '删除' }).click()
  await confirm.getByRole('button', { name: '确认删除' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText('已删除', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /打车回家/ })).toHaveCount(0)
  await expect(page.locator('main')).toContainText('-¥ 12.00')
})

test('统计口径、月份切换、柱状图选中某日并跳到账单对应日期', async ({ page, testUser }) => {
  await login(page, testUser.account)
  await addRecord(page, { amount: '32', note: '午餐' })
  await addRecord(page, { amount: '4', category: '交通', note: '地铁' })

  await tab(page, '统计').click()
  await expect(page).toHaveURL(/#\/stats$/)
  await expect(page.getByRole('heading', { name: monthLabel(new Date()) })).toBeVisible()

  const summary = page.locator('section[aria-label="月度汇总"]')
  await expect(summary).toContainText('¥ 36.00')
  await expect(summary).toContainText('2 笔')
  await expect(summary).toContainText('¥ 36.00')

  const categories = page.locator('section[aria-label="分类占比"]')
  await expect(categories).toContainText('共 2 个分类')
  await expect(categories.locator('li').first()).toContainText('餐饮')
  await expect(categories.locator('li').first()).toContainText('88.9%')
  await expect(categories.locator('li').nth(1)).toContainText('交通')
  await expect(categories.locator('li').nth(1)).toContainText('11.1%')

  const today = new Date()
  const day = today.getDate()
  const bar = page
    .locator('[role="group"][aria-label="每日支出柱状图"] button')
    .nth(day - 1)
  await bar.click()
  const detail = page.locator('section[aria-label="每日趋势"]')
  await expect(detail).toContainText(`¥ 36.00 · ${today.getMonth() + 1}月${day}日`)

  await detail.getByRole('button', { name: /查看当日账单/ }).click()
  await expect(page).toHaveURL(/#\/bills$/)
  const group = page.locator(`[data-bill-group="${localDateStr(today)}"]`)
  await expect(group).toBeVisible()
  await expect(group).toContainText('¥ 36.00')

  // 上个月没有账单：空状态，且「回到本月」恢复
  await tab(page, '统计').click()
  await page.getByRole('button', { name: '上个月' }).click()
  const prevLabel = monthLabel(new Date(today.getFullYear(), today.getMonth() - 1, 1))
  await expect(page.getByRole('heading', { name: prevLabel })).toBeVisible()
  await expect(page.getByText(`${prevLabel}还没有账单`)).toBeVisible()
  await expect(page.getByRole('button', { name: '下个月' })).toBeEnabled()
  await page.getByRole('button', { name: '回到本月' }).click()
  await expect(summary).toContainText('¥ 36.00')
})

test('分类新增、重名拦截、编辑、排序、删除与保护规则（本机分类管理）', async ({ page, testUser }) => {
  await login(page, testUser.account)
  await tab(page, '我的').click()
  await page.getByRole('link', { name: /分类管理/ }).click()
  await expect(page).toHaveURL(/#\/me\/categories$/)
  await expect(page.getByText('已使用 14 / 30 个分类')).toBeVisible()

  await page.getByRole('button', { name: '新增' }).click()
  let sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { name: '新增分类' })).toBeVisible()
  await sheet.getByRole('button', { name: '保 存' }).click()
  await expect(page.locator('#cat-name-error')).toContainText('请输入 1 到 6 个字的分类名称')

  await page.locator('#category-name').fill('奶茶')
  await sheet.getByRole('button', { name: '天空蓝' }).click()
  await sheet.getByRole('button', { name: '保 存' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText('已新增分类')).toBeVisible()
  await expect(page.getByText('已使用 15 / 30 个分类')).toBeVisible()
  let items = page.locator('main ul > li')
  await expect(items).toHaveCount(15)
  await expect(items.nth(13)).toContainText('奶茶')
  await expect(items.nth(14)).toContainText('其他')

  // 重名拦截 + 放弃确认
  await page.getByRole('button', { name: '新增' }).click()
  sheet = page.getByRole('dialog')
  await page.locator('#category-name').fill('餐饮')
  await sheet.getByRole('button', { name: '保 存' }).click()
  await expect(page.locator('#cat-name-error')).toContainText('分类名称已存在')
  await sheet.getByRole('button', { name: '关闭' }).click()
  const confirm = page.getByRole('alertdialog')
  await confirm.getByRole('button', { name: '放弃' }).click()
  await expect(sheet).toBeHidden()
  await expect(items).toHaveCount(15)

  // 编辑名称与图标
  await items.nth(13).getByRole('button').first().click()
  sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { name: '编辑分类' })).toBeVisible()
  await page.locator('#category-name').fill('饮品')
  await sheet.getByRole('button', { name: '保 存' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText('已更新分类')).toBeVisible()
  await expect(items.nth(13)).toContainText('饮品')

  // 上移一位
  await page.getByRole('button', { name: '上移 饮品' }).click()
  items = page.locator('main ul > li')
  await expect(items.nth(12)).toContainText('饮品')
  await expect(items.nth(13)).toContainText('宠物')

  // 删除分类与保护规则（分类管理仍使用本机数据，账单/统计已改用后端）
  await page.getByRole('button', { name: '删除 饮品' }).click()
  const deleteConfirm = page.getByRole('alertdialog')
  await expect(deleteConfirm).toContainText('删除后不可恢复。')
  await deleteConfirm.getByRole('button', { name: '确认删除' }).click()
  await expect(page.getByText('已删除分类，账单已归入「其他」')).toBeVisible()
  await expect(page.getByText('已使用 14 / 30 个分类')).toBeVisible()
  await expect(page.getByRole('button', { name: '删除 饮品' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '上移 其他' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '删除 其他' })).toHaveCount(0)
  await expect(page.locator('main ul > li').last()).toContainText('其他')
  await expect(items).toHaveCount(14)
})

test('本机数据备份：导出、拒绝坏文件、预览并覆盖恢复', async ({ page, testUser }, testInfo) => {
  await login(page, testUser.account)

  // 备份与导入仍针对本机 ledger.v1.data；直接写入一份本机账单作为初始数据
  const today = new Date()
  const seedIso = new Date().toISOString()
  const localSeed = {
    schemaVersion: 1,
    records: [
      {
        id: 'r_local_1',
        amount: 3200,
        categoryId: 'c_food',
        date: localDateStr(today),
        time: '12:00',
        note: '午餐',
        createdAt: seedIso,
        updatedAt: seedIso,
      },
    ],
    categories: [
      { id: 'c_food', name: '餐饮', icon: '🍜', color: '#DB4241', order: 1, preset: true },
      { id: 'c_other', name: '其他', icon: '📦', color: '#8A9099', order: 2, preset: true },
    ],
    settings: { lastCategoryId: 'c_food', lastPayment: null, lastBackupAt: null },
  }
  await page.evaluate(
    ({ key, value }) => window.localStorage.setItem(key, value),
    { key: DATA_KEY, value: JSON.stringify(localSeed) },
  )
  await page.reload()

  await tab(page, '我的').click()
  await page.getByRole('link', { name: /数据备份与恢复/ }).click()
  await expect(page).toHaveURL(/#\/me\/backup$/)
  const overview = page.locator('section[aria-label="本机数据概况"]')
  const restoreSection = page.locator('section[aria-label="恢复"]')
  await expect(overview.getByText('1 笔', { exact: true })).toBeVisible()
  await expect(overview.getByText('尚未备份', { exact: true })).toBeVisible()

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出备份' }).click(),
  ])
  const expectedName = `账单备份_${localDateStr(today)}.json`
  expect(download.suggestedFilename()).toBe(expectedName)
  const exportedPath = await download.path()
  const exported = JSON.parse(await readFile(exportedPath, 'utf8'))
  expect(exported.app).toBe('ledger')
  expect(exported.schemaVersion).toBe(1)
  expect(exported.records).toHaveLength(1)
  expect(exported.records[0].amount).toBe(3200)
  expect(typeof exported.exportedAt).toBe('string')
  await expect(page.getByText('备份已导出')).toBeVisible()
  await expect(page.getByText('尚未备份')).toHaveCount(0)

  // 坏文件：不改变数据
  const badPath = testInfo.outputPath('bad.json')
  await writeFile(badPath, '{oops', 'utf8')
  await page.locator('input[type="file"]').setInputFiles(badPath)
  await expect(page.getByRole('alert')).toContainText('无法恢复这个文件')
  await expect(page.getByRole('alert')).toContainText('这不是有效的备份文件')
  await expect(page.getByRole('alert')).toContainText('当前数据没有改动')
  await expect(overview.getByText('1 笔', { exact: true })).toBeVisible()

  // 结构不合法的备份：整体拒绝并列出原因
  const invalidData = {
    app: 'ledger',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    categories: [
      { id: 'c_food', name: '餐饮', icon: '🍜', color: '#DB4241', order: 1, preset: true },
      { id: 'c_other', name: '其他', icon: '📦', color: '#8A9099', order: 2, preset: true },
    ],
    records: [
      {
        id: 'r_bad',
        amount: -1,
        categoryId: 'c_food',
        date: '2026-12-24',
        time: '10:00',
        note: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    settings: { lastCategoryId: 'c_food', lastBackupAt: null },
  }
  const invalidPath = testInfo.outputPath('invalid.json')
  await writeFile(invalidPath, JSON.stringify(invalidData), 'utf8')
  await page.locator('input[type="file"]').setInputFiles(invalidPath)
  await expect(page.getByRole('alert')).toContainText('第 1 笔账单')
  await expect(page.getByRole('alert')).toContainText('金额不合法')
  await expect(overview.getByText('1 笔', { exact: true })).toBeVisible()

  // 合法备份：先预览，再确认覆盖
  const nowIso = new Date().toISOString()
  const restorable = {
    app: 'ledger',
    schemaVersion: 1,
    exportedAt: '2026-11-30T02:00:00.000Z',
    categories: [
      { id: 'c_food', name: '餐饮', icon: '🍜', color: '#DB4241', order: 1, preset: true },
      { id: 'c_coffee', name: '咖啡', icon: '☕', color: '#7D5EE0', order: 2, preset: false },
      { id: 'c_other', name: '其他', icon: '📦', color: '#8A9099', order: 3, preset: true },
    ],
    records: [
      {
        id: 'r_restore_1',
        amount: 2500,
        categoryId: 'c_coffee',
        date: localDateStr(today),
        time: '09:30',
        note: '拿铁',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'r_restore_2',
        amount: 1500,
        categoryId: 'c_food',
        date: localDateStr(today),
        time: '12:00',
        note: '午饭',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    settings: { lastCategoryId: 'c_food', lastBackupAt: null },
  }
  const goodPath = testInfo.outputPath('restore.json')
  await writeFile(goodPath, JSON.stringify(restorable), 'utf8')
  await page.locator('input[type="file"]').setInputFiles(goodPath)
  await expect(restoreSection.getByText('备份校验通过')).toBeVisible()
  await expect(restoreSection.getByText('2 笔', { exact: true })).toBeVisible()
  await expect(restoreSection.getByText('3 个', { exact: true })).toBeVisible()
  await expect(restoreSection.getByText('¥ 40.00', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '恢复并覆盖当前数据' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('恢复并覆盖当前数据？')
  await dialog.getByRole('button', { name: '恢复并覆盖', exact: true }).click()
  await expect(page.getByText('已恢复 2 笔账单')).toBeVisible()
  await expect(overview.getByText('2 笔', { exact: true })).toBeVisible()
  await expect(overview.getByText('3 个', { exact: true })).toBeVisible()

  // 恢复后的数据写入本地存储（首页/统计页已改用后端，不再读取这份本机账单）
  const stored = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? 'null'), DATA_KEY)
  expect(stored.records).toHaveLength(2)
  expect(stored.categories.map((c: { id: string }) => c.id)).toEqual(['c_food', 'c_coffee', 'c_other'])
})

test('记满 20 笔且从未备份时在「我的」提醒，导出后提醒消失', async ({ page, testUser }, testInfo) => {
  await login(page, testUser.account)
  const nowIso = new Date().toISOString()
  const records = Array.from({ length: 20 }, (_, index) => ({
    id: `r_many_${index}`,
    amount: 100,
    categoryId: 'c_food',
    date: '2026-11-15',
    time: '12:00',
    note: `第${index + 1}笔`,
    createdAt: nowIso,
    updatedAt: nowIso,
  }))
  const backup = {
    app: 'ledger',
    schemaVersion: 1,
    exportedAt: nowIso,
    categories: [
      { id: 'c_food', name: '餐饮', icon: '🍜', color: '#DB4241', order: 1, preset: true },
      { id: 'c_other', name: '其他', icon: '📦', color: '#8A9099', order: 2, preset: true },
    ],
    records,
    settings: { lastCategoryId: 'c_food', lastBackupAt: null },
  }
  const path = testInfo.outputPath('twenty.json')
  await writeFile(path, JSON.stringify(backup), 'utf8')

  await page.goto('/#/me/backup')
  await page.locator('input[type="file"]').setInputFiles(path)
  await expect(page.getByText('备份校验通过')).toBeVisible()
  await page.getByRole('button', { name: '恢复并覆盖当前数据' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '恢复并覆盖', exact: true }).click()
  await expect(page.getByText('已恢复 20 笔账单')).toBeVisible()

  await tab(page, '我的').click()
  const reminder = page.getByRole('link', { name: /已有 20 笔账单，还没有备份过/ })
  await expect(reminder).toBeVisible()
  await reminder.click()
  await expect(page).toHaveURL(/#\/me\/backup$/)

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出备份' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/^账单备份_\d{4}-\d{2}-\d{2}\.json$/)
  await expect(page.getByText('备份已导出')).toBeVisible()

  await tab(page, '我的').click()
  await expect(page.getByText(/还没有备份过/)).toHaveCount(0)
  await expect(page.getByText('已有 20 笔账单，还没有备份过')).toHaveCount(0)
  await expect(page.locator('section[aria-label="功能与设置"]')).toContainText('上次备份：')
})
