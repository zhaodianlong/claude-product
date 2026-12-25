import { expect, test } from '@playwright/test'
import {
  createE2eFixtures,
  gotoNav,
  loginAs,
  shiftDate,
  todayInZone,
  type E2eFixtures,
} from './support'

let fixtures: E2eFixtures

test.beforeAll(async () => {
  fixtures = await createE2eFixtures()
})

test.afterAll(async () => {
  if (fixtures) await fixtures.cleanup()
})

test('未登录访问受保护页面会跳转登录，表单校验通过后登录并回跳原页面', async ({ page }) => {
  await page.goto('/#/users')
  await expect(page).toHaveURL(/#\/login\?redirect=(%2F|\/)users/)
  await expect(page.getByRole('heading', { name: '欢迎回来' })).toBeVisible()

  await page.getByTestId('login-submit').click()
  await expect(page.getByTestId('login-error')).toContainText('请输入管理员账号')

  await page.getByTestId('login-username').fill(fixtures.admins.super.username)
  await page.getByTestId('login-password').fill('WrongPass@12345')
  await page.getByTestId('login-submit').click()
  await expect(page.getByTestId('login-error')).toContainText('用户名或密码错误')
  await expect(page.getByTestId('login-password')).toHaveValue('')

  await page.getByTestId('login-password').fill(fixtures.password)
  await page.getByTestId('login-submit').click()
  await expect(page).toHaveURL(/#\/users$/)
  await expect(page.getByRole('heading', { name: '用户管理', level: 2 })).toBeVisible()
  await expect(page.getByText(fixtures.admins.super.displayName).first()).toBeVisible()

  // 刷新后仍保持登录（sessionStorage 会话 + /auth/me 校验）
  await page.reload()
  await expect(page.getByRole('heading', { name: '用户管理', level: 2 })).toBeVisible()
  await expect(page.getByTestId('logout-button')).toBeVisible()
})

test('数据概览展示指标、趋势图与测试数据，时间范围切换与自定义校验正确', async ({ page }) => {
  await loginAs(page, fixtures.admins.super.username, fixtures.password)
  await expect(page).toHaveURL(/#\/dashboard$/)
  await expect(page.getByRole('heading', { name: '数据概览', level: 2 })).toBeVisible()

  for (const name of ['dashboard', 'analytics', 'users', 'records', 'categories', 'admins', 'audit-logs']) {
    await expect(page.getByTestId(`nav-${name}`)).toBeVisible()
  }

  await expect(page.getByTestId('kpi-total-users')).toContainText('累计注册用户')
  await expect(page.getByTestId('kpi-total-expense')).toContainText('¥')
  await expect(page.getByTestId('kpi-active-users')).toContainText('活跃用户')
  await expect(page.getByTestId('kpi-max-day')).toContainText('最高单日支出')
  await expect(page.getByTestId('expense-trend-card').locator('[role="img"]')).toHaveCount(1)
  await expect(page.getByTestId('user-trend-card').locator('[role="img"]')).toHaveCount(1)
  await expect(page.getByTestId('top-categories-card')).toContainText('餐饮')
  await expect(page.getByTestId('top-users-card')).toContainText(fixtures.user.account)
  await expect(page.getByTestId('recent-users-card')).toContainText(fixtures.user.account)
  await expect(page.getByTestId('recent-records-card')).toContainText(fixtures.user.notes.big)

  const today = todayInZone()

  // 切换「近 7 天」
  const [weekResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/dashboard?') && response.url().includes('from='),
    ),
    page.getByTestId('range-preset-7d').click(),
  ])
  expect(weekResponse.status()).toBe(200)
  const weekPayload = await weekResponse.json()
  expect(weekPayload.data.range).toEqual({ from: shiftDate(today, -6), to: today })
  await expect(page.getByTestId('range-preset-7d')).toHaveAttribute('aria-pressed', 'true')

  // 自定义结束日期：仍满足开始 <= 结束
  const customTo = shiftDate(today, -3)
  const [customResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/dashboard?') &&
        response.url().includes(`to=${customTo}`),
    ),
    page.getByTestId('range-to').fill(customTo),
  ])
  expect(customResponse.status()).toBe(200)
  expect((await customResponse.json()).data.range).toEqual({
    from: shiftDate(today, -6),
    to: customTo,
  })

  // 结束日期早于开始日期：前端拦截并提示
  await page.getByTestId('range-to').fill(shiftDate(today, -10))
  await expect(
    page.getByRole('alert').filter({ hasText: '开始日期不能晚于结束日期' }),
  ).toBeVisible()

  // 回到「近 30 天」清除错误并重新请求
  const [monthResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/dashboard?') &&
        response.url().includes(`to=${today}`) &&
        response.url().includes(`from=${shiftDate(today, -29)}`),
    ),
    page.getByTestId('range-preset-30d').click(),
  ])
  expect(monthResponse.status()).toBe(200)
  await expect(
    page.getByRole('alert').filter({ hasText: '开始日期不能晚于结束日期' }),
  ).toHaveCount(0)
})

test('数据分析员可查看支出分析与分类统计，但不能进入系统管理', async ({ page }) => {
  await loginAs(page, fixtures.admins.analyst.username, fixtures.password)
  await expect(page.getByTestId('nav-analytics')).toBeVisible()
  await expect(page.getByTestId('nav-categories')).toBeVisible()
  await expect(page.getByTestId('nav-admins')).toHaveCount(0)
  await expect(page.getByTestId('nav-audit-logs')).toHaveCount(0)

  await gotoNav(page, 'analytics')
  await expect(page.getByRole('heading', { name: '支出分析', level: 2 })).toBeVisible()
  await expect(page.getByTestId('analytics-insight')).toContainText('区间洞察')
  await expect(page.getByTestId('analytics-total-expense')).toContainText('¥')
  await expect(page.getByTestId('analytics-trend-card').locator('[role="img"]')).toHaveCount(1)
  await expect(page.getByTestId('analytics-categories')).toContainText('餐饮')
  await expect(page.getByTestId('analytics-categories')).toContainText(fixtures.user.customCategoryName)
  await expect(page.getByTestId('analytics-users')).toContainText(fixtures.user.account)

  // 切换近 7 天，自定义分类（456 元）仍在范围内
  const [analyticsResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/analytics?') && response.url().includes('from='),
    ),
    page.getByTestId('range-preset-7d').click(),
  ])
  expect(analyticsResponse.status()).toBe(200)
  expect((await analyticsResponse.json()).data.range).toEqual({
    from: shiftDate(todayInZone(), -6),
    to: todayInZone(),
  })
  await expect(page.getByTestId('analytics-categories')).toContainText('¥456.00')

  // 分类统计
  await gotoNav(page, 'categories')
  await expect(page.getByRole('heading', { name: '分类统计', level: 2 })).toBeVisible()
  const customRow = page.getByTestId(`category-row-${fixtures.user.customCategoryId}`)
  await expect(customRow).toBeVisible()
  await expect(customRow).toContainText(fixtures.user.customCategoryName)
  await expect(customRow).toContainText('自定义')
  await expect(customRow).toContainText('¥456.00')
  await expect(page.getByTestId('category-row-c_food')).toContainText('餐饮')
  await expect(page.getByTestId('category-row-c_food')).toContainText('预设')
  await expect(page.getByTestId('categories-total-expense')).toContainText('¥')

  const [categoryResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/categories?') && response.url().includes('from='),
    ),
    page.getByTestId('range-preset-7d').click(),
  ])
  expect(categoryResponse.status()).toBe(200)
  await expect(page.getByTestId('range-preset-7d')).toHaveAttribute('aria-pressed', 'true')
  await expect(customRow).toContainText('¥456.00')

  await page.getByTestId('categories-only-used').check()
  await expect(page.getByTestId('categories-only-used')).toBeChecked()
  await expect(customRow).toBeVisible()

  // 直接访问系统管理页会被权限守卫拦回总览
  await page.goto('/#/system/admins')
  await expect(page).toHaveURL(/#\/dashboard$/)
  await expect(
    page.locator('[role="status"]').filter({ hasText: '当前账号无权访问该页面' }),
  ).toBeVisible()
})

test('查看者仅能访问总览、用户与账单，受限页面会重定向回总览', async ({ page }) => {
  await loginAs(page, fixtures.admins.viewer.username, fixtures.password)
  await expect(page.getByTestId('nav-dashboard')).toBeVisible()
  await expect(page.getByTestId('nav-users')).toBeVisible()
  await expect(page.getByTestId('nav-records')).toBeVisible()
  for (const name of ['analytics', 'categories', 'admins', 'audit-logs']) {
    await expect(page.getByTestId(`nav-${name}`)).toHaveCount(0)
  }

  await gotoNav(page, 'users')
  await expect(page.getByRole('heading', { name: '用户管理', level: 2 })).toBeVisible()
  await gotoNav(page, 'records')
  await expect(page.getByRole('heading', { name: '账单明细', level: 2 })).toBeVisible()

  await page.goto('/#/analytics')
  await expect(page).toHaveURL(/#\/dashboard$/)
  await expect(
    page.locator('[role="status"]').filter({ hasText: '当前账号无权访问该页面' }),
  ).toBeVisible()

  await page.goto('/#/system/audit-logs')
  await expect(page).toHaveURL(/#\/dashboard$/)
  await expect(page.getByTestId('nav-analytics')).toHaveCount(0)
})

test('用户列表支持搜索与日期校验，用户详情支持范围过滤并可跳转账单明细', async ({ page }) => {
  await loginAs(page, fixtures.admins.super.username, fixtures.password)
  await gotoNav(page, 'users')
  await expect(page.getByRole('heading', { name: '用户管理', level: 2 })).toBeVisible()

  await page.getByTestId('users-keyword').fill(fixtures.user.account)
  const [usersResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/users?') && response.url().includes('keyword='),
    ),
    page.getByTestId('users-search').click(),
  ])
  expect(usersResponse.status()).toBe(200)
  await expect(page.getByTestId('users-table').locator('tbody tr')).toHaveCount(1)
  const row = page.getByTestId('users-table').locator('tbody tr').first()
  await expect(row).toContainText(fixtures.user.account)
  await expect(row).toContainText(`ID ${fixtures.user.id}`)
  await expect(row).toContainText('¥101,478.00')
  await expect(row).toContainText('5')

  // 只填注册开始日期 → 校验提示
  await page.getByTestId('users-from').fill(todayInZone())
  await page.getByTestId('users-search').click()
  await expect(page.getByTestId('users-filter-error')).toContainText('请同时选择')
  await page.getByTestId('users-from').fill('')

  // 进入详情
  await row.getByTestId('user-account-link').click()
  await expect(page).toHaveURL(new RegExp(`#/users/${fixtures.user.id}$`))
  await expect(page.getByTestId('user-detail-account')).toHaveText(fixtures.user.account)
  await expect(page.getByTestId('user-detail-total')).toContainText('¥ 101,478.00')
  await expect(page.getByTestId('user-detail-page')).toContainText('上次使用分类')
  await expect(page.getByTestId('user-detail-page')).toContainText('餐饮')
  await expect(page.getByTestId('user-detail-page')).toContainText('alipay')
  await expect(page.getByTestId('user-detail-page')).toContainText('2026-12-20 12:00')
  await expect(page.getByTestId('user-detail-categories').locator('tbody tr')).toHaveCount(3)
  await expect(page.getByTestId('user-detail-categories')).toContainText('¥100,899.00')
  await expect(page.getByTestId('user-detail-categories')).toContainText('¥456.00')
  await expect(page.getByTestId('user-detail-categories')).toContainText('¥123.00')
  await expect(page.getByTestId('user-detail-monthly').locator('[role="img"]')).toHaveCount(1)
  await expect(page.getByTestId('user-detail-recent-records').locator('tbody tr')).toHaveCount(5)
  await expect(page.getByTestId('user-detail-recent-records')).toContainText(fixtures.user.notes.older)

  // 近 5 天范围：仅剩 3 笔（¥100,578.00）
  const today = todayInZone()
  await page.getByTestId('user-detail-from').fill(shiftDate(today, -5))
  await page.getByTestId('user-detail-to').fill(today)
  const [rangeResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes(`/api/admin/users/${fixtures.user.id}?`) &&
        response.url().includes('from='),
    ),
    page.getByTestId('user-detail-apply-range').click(),
  ])
  expect(rangeResponse.status()).toBe(200)
  await expect(page.getByTestId('user-detail-total')).toContainText('¥ 100,578.00')
  await expect(page.getByTestId('user-detail-categories').locator('tbody tr')).toHaveCount(3)
  await expect(page.getByTestId('user-detail-categories')).toContainText('¥99,999.00')
  await expect(page.getByTestId('user-detail-page')).toContainText('当前统计范围')

  // 清空范围回到全部时间
  const [clearResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes(`/api/admin/users/${fixtures.user.id}`) &&
        !response.url().includes('from='),
    ),
    page.getByTestId('user-detail-clear-range').click(),
  ])
  expect(clearResponse.status()).toBe(200)
  await expect(page.getByTestId('user-detail-total')).toContainText('¥ 101,478.00')

  // 跳转账单明细并自动锁定该用户
  await Promise.all([
    page.waitForURL(/#\/records\?/),
    page.getByTestId('user-detail-records-link').click(),
  ])
  await expect(page.getByTestId('records-locked-user')).toContainText(fixtures.user.account)
  await expect(page.getByTestId('records-table').locator('tbody tr')).toHaveCount(5)
  await expect(page.getByTestId('records-summary-total')).toContainText('¥ 101,478.00')

  const [allRecordsResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/records?') && !response.url().includes('userId='),
    ),
    page.getByTestId('records-clear-locked-user').click(),
  ])
  expect(allRecordsResponse.status()).toBe(200)
  expect((await allRecordsResponse.json()).data.total).toBeGreaterThanOrEqual(5)
  await expect(page.getByTestId('records-locked-user')).toHaveCount(0)
})

test('账单明细支持组合筛选、金额与日期校验，并可查看账单详情抽屉', async ({ page }) => {
  await loginAs(page, fixtures.admins.super.username, fixtures.password)
  await gotoNav(page, 'records')
  await expect(page.getByRole('heading', { name: '账单明细', level: 2 })).toBeVisible()

  // 账号 + 备注关键词
  await page.getByTestId('records-account').fill(fixtures.user.account)
  await page.getByTestId('records-keyword').fill(fixtures.run)
  const [keywordResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/records?') && response.url().includes('keyword='),
    ),
    page.getByTestId('records-search').click(),
  ])
  expect(keywordResponse.status()).toBe(200)
  await expect(page.getByTestId('records-table').locator('tbody tr')).toHaveCount(5)
  await expect(page.getByTestId('records-summary-total')).toContainText('¥ 101,478.00')

  // 金额区间 400~700 元：命中 456 与 600，共 2 笔 ¥1,056.00
  await page.getByTestId('records-keyword').fill('')
  await page.getByTestId('records-min').fill('400')
  await page.getByTestId('records-max').fill('700')
  const [amountResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/records?') &&
        response.url().includes('minAmountCents=400'),
    ),
    page.getByTestId('records-search').click(),
  ])
  expect(amountResponse.status()).toBe(200)
  await expect(page.getByTestId('records-table').locator('tbody tr')).toHaveCount(2)
  await expect(page.getByTestId('records-summary-total')).toContainText('¥ 1,056.00')
  await expect(page.getByTestId('records-table')).toContainText(fixtures.user.notes.gift)
  await expect(page.getByTestId('records-table')).toContainText(fixtures.user.notes.older)

  // 重置后按分类筛选
  const [resetOne] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/records?') && !response.url().includes('userId='),
    ),
    page.getByTestId('records-reset').click(),
  ])
  expect(resetOne.status()).toBe(200)

  await page.getByTestId('records-account').fill(fixtures.user.account)
  await page.getByTestId('records-category').selectOption(fixtures.user.customCategoryId)
  const [categoryResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/records?') &&
        response.url().includes(`categoryId=${fixtures.user.customCategoryId}`),
    ),
    page.getByTestId('records-search').click(),
  ])
  expect(categoryResponse.status()).toBe(200)
  await expect(page.getByTestId('records-table').locator('tbody tr')).toHaveCount(1)
  await expect(page.getByTestId('records-summary-total')).toContainText('¥ 456.00')
  await expect(page.getByTestId('records-table')).toContainText(fixtures.user.customCategoryName)
  await expect(page.getByTestId('records-table')).toContainText(fixtures.user.notes.gift)

  // 表单校验：金额格式、金额区间、日期成对
  const [resetTwo] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/records?') && !response.url().includes('userId='),
    ),
    page.getByTestId('records-reset').click(),
  ])
  expect(resetTwo.status()).toBe(200)

  await page.getByTestId('records-min').fill('abc')
  await page.getByTestId('records-search').click()
  await expect(page.getByTestId('records-filter-error')).toContainText('最低金额格式不正确')

  await page.getByTestId('records-min').fill('100')
  await page.getByTestId('records-max').fill('50')
  await page.getByTestId('records-search').click()
  await expect(page.getByTestId('records-filter-error')).toContainText('最低金额不能大于最高金额')

  const [resetThree] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/records?') && !response.url().includes('userId='),
    ),
    page.getByTestId('records-reset').click(),
  ])
  expect(resetThree.status()).toBe(200)

  await page.getByTestId('records-from').fill(todayInZone())
  await page.getByTestId('records-search').click()
  await expect(page.getByTestId('records-filter-error')).toContainText('请同时选择消费开始日期和结束日期')

  const [resetFour] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/records?') && !response.url().includes('userId='),
    ),
    page.getByTestId('records-reset').click(),
  ])
  expect(resetFour.status()).toBe(200)

  // 查找大额账单并打开详情抽屉
  await page.getByTestId('records-account').fill(fixtures.user.account)
  await page.getByTestId('records-keyword').fill(fixtures.user.notes.big)
  const [bigResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/records?') && response.url().includes('keyword='),
    ),
    page.getByTestId('records-search').click(),
  ])
  expect(bigResponse.status()).toBe(200)
  await expect(page.getByTestId('records-table').locator('tbody tr')).toHaveCount(1)
  await expect(page.getByTestId('records-summary-total')).toContainText('¥ 99,999.00')

  await page.getByTestId('record-detail-button').first().click()
  await expect(page.getByRole('dialog', { name: '账单详情' })).toBeVisible()
  await expect(page.getByTestId('record-drawer-amount')).toHaveText('¥ 99,999.00')
  const drawer = page.getByTestId('record-drawer')
  await expect(drawer).toContainText(fixtures.user.account)
  await expect(drawer).toContainText(fixtures.user.notes.big)
  await expect(drawer).toContainText('餐饮')
  await expect(drawer).toContainText('未设置')
  await expect(drawer).toContainText(`r_e2e_${fixtures.run}_1`)

  await page.keyboard.press('Escape')
  await expect(page.getByTestId('record-drawer')).toHaveCount(0)
})

test('超级管理员可新增、编辑、禁用管理员并重置密码，变更立即生效', async ({ page, browser }) => {
  await loginAs(page, fixtures.admins.super.username, fixtures.password)
  await gotoNav(page, 'admins')
  await expect(page.getByRole('heading', { name: '管理员', level: 2 })).toBeVisible()
  await expect(page.getByTestId('admins-table')).toContainText(fixtures.admins.super.username)
  await expect(page.getByTestId('admins-table')).toContainText('当前账号')

  const newUsername = fixtures.createdAdminUsername
  const createdPassword = 'E2eCreated@123'
  const resetPassword = 'E2eReset@1234'

  // 新增：前端校验
  await page.getByTestId('admin-create-open').click()
  const createDialog = page.getByRole('dialog', { name: '新增管理员' })
  await expect(createDialog).toBeVisible()
  await page.getByTestId('admin-create-submit').click()
  await expect(page.getByTestId('admin-create-error')).toContainText('用户名需为 3 到 64 个不含空白的字符')

  await page.getByTestId('admin-create-username').fill(newUsername)
  await page.getByTestId('admin-create-display').fill('E2E新管理员')
  await page.getByTestId('admin-create-role').selectOption('ANALYST')
  await page.getByTestId('admin-create-password').fill('short')
  await page.getByTestId('admin-create-submit').click()
  await expect(page.getByTestId('admin-create-error')).toContainText('12 到 128')

  const [createResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/admin/admins') && response.request().method() === 'POST',
    ),
    (async () => {
      await page.getByTestId('admin-create-password').fill(createdPassword)
      await page.getByTestId('admin-create-submit').click()
    })(),
  ])
  expect(createResponse.status()).toBe(201)
  await expect(createDialog).toHaveCount(0)

  const row = page.getByTestId(`admin-row-${newUsername}`)
  await expect(row).toContainText('E2E新管理员')
  await expect(row).toContainText('数据分析员')
  await expect(row).toContainText('启用')

  // 编辑：改名并降级为查看者
  await page.getByTestId(`admin-edit-${newUsername}`).click()
  const editDialog = page.getByRole('dialog', { name: '编辑管理员' })
  await expect(editDialog).toBeVisible()
  await page.getByTestId('admin-edit-display').fill('E2E已改名')
  await page.getByTestId('admin-edit-role').selectOption('VIEWER')
  const [editResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/admins/') && response.request().method() === 'PATCH',
    ),
    page.getByTestId('admin-edit-submit').click(),
  ])
  expect(editResponse.status()).toBe(200)
  await expect(editDialog).toHaveCount(0)
  await expect(row).toContainText('E2E已改名')
  await expect(row).toContainText('查看者')

  // 重置密码：两次输入不一致校验
  await page.getByTestId(`admin-reset-${newUsername}`).click()
  const resetDialog = page.getByRole('dialog', { name: '重置密码' })
  await expect(resetDialog).toBeVisible()
  await page.getByTestId('admin-reset-password').fill(resetPassword)
  await page.getByTestId('admin-reset-confirm').fill('E2eMismatch@123')
  await page.getByTestId('admin-reset-submit').click()
  await expect(page.getByTestId('admin-reset-error')).toContainText('两次输入的新密码不一致')

  const [resetResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/reset-password') && response.request().method() === 'POST',
    ),
    (async () => {
      await page.getByTestId('admin-reset-confirm').fill(resetPassword)
      await page.getByTestId('admin-reset-submit').click()
    })(),
  ])
  expect(resetResponse.status()).toBe(200)
  await expect(resetDialog).toHaveCount(0)
  await expect(
    page.locator('[role="status"]').filter({ hasText: '密码已重置' }),
  ).toBeVisible()

  // 新上下文验证：旧密码失效、新密码可登录且仅有查看者导航
  const newContext = await browser.newContext({ baseURL: 'http://127.0.0.1:5181' })
  const newPage = await newContext.newPage()
  await newPage.goto('/#/login')
  await newPage.getByTestId('login-username').fill(newUsername)
  await newPage.getByTestId('login-password').fill(createdPassword)
  await newPage.getByTestId('login-submit').click()
  await expect(newPage.getByTestId('login-error')).toContainText('用户名或密码错误')

  await newPage.getByTestId('login-password').fill(resetPassword)
  await newPage.getByTestId('login-submit').click()
  await expect(newPage).toHaveURL(/#\/dashboard$/)
  await expect(newPage.getByTestId('logout-button')).toBeVisible()
  await expect(newPage.getByTestId('nav-dashboard')).toBeVisible()
  await expect(newPage.getByTestId('nav-analytics')).toHaveCount(0)
  await expect(newPage.getByTestId('nav-admins')).toHaveCount(0)

  // 禁用该管理员，其在线会话立即失效
  await page.getByTestId(`admin-edit-${newUsername}`).click()
  await page.getByTestId('admin-edit-status').selectOption('DISABLED')
  const [disableResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/admins/') && response.request().method() === 'PATCH',
    ),
    page.getByTestId('admin-edit-submit').click(),
  ])
  expect(disableResponse.status()).toBe(200)
  await expect(row).toContainText('已禁用')

  await newPage.reload()
  await expect(newPage).toHaveURL(/#\/login/)
  await expect(newPage.getByRole('heading', { name: '欢迎回来' })).toBeVisible()
  await newContext.close()
})

test('审计日志展示关键操作，支持动作与结果筛选、查看详情和日期校验', async ({ page }) => {
  await loginAs(page, fixtures.admins.super.username, fixtures.password)
  await gotoNav(page, 'audit-logs')
  await expect(page.getByRole('heading', { name: '审计日志', level: 2 })).toBeVisible()
  await expect(page.getByTestId('audit-table')).toContainText(fixtures.admins.super.username)
  await expect(page.getByTestId('audit-total')).toContainText('共')

  // 按动作筛选：修改管理员
  await page.getByTestId('audit-action').selectOption('UPDATE_ADMIN')
  const [updateResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/audit-logs?') &&
        response.url().includes('action=UPDATE_ADMIN'),
    ),
    page.getByTestId('audit-search').click(),
  ])
  expect(updateResponse.status()).toBe(200)
  const rows = page.getByTestId('audit-row')
  await expect(rows.first()).toBeVisible()
  const rowCount = await rows.count()
  expect(rowCount).toBeGreaterThanOrEqual(1)
  for (let index = 0; index < rowCount; index += 1) {
    await expect(rows.nth(index)).toContainText('修改管理员')
  }

  // 查看 JSON 详情弹窗，Esc 关闭
  await rows.first().getByTestId('audit-detail-button').click()
  const detailDialog = page.getByRole('dialog', { name: '审计日志详情' })
  await expect(detailDialog).toBeVisible()
  await expect(page.getByTestId('audit-detail-modal')).toContainText('"')
  await page.keyboard.press('Escape')
  await expect(detailDialog).toHaveCount(0)

  // 登录失败筛选
  await page.getByTestId('audit-action').selectOption('LOGIN_FAILED')
  await page.getByTestId('audit-result').selectOption('FAILURE')
  const [failureResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/audit-logs?') &&
        response.url().includes('action=LOGIN_FAILED') &&
        response.url().includes('result=FAILURE'),
    ),
    page.getByTestId('audit-search').click(),
  ])
  expect(failureResponse.status()).toBe(200)
  await expect(page.getByTestId('audit-row').first()).toContainText('登录失败')
  await expect(page.getByTestId('audit-row').first()).toContainText('失败')

  // 重置后校验日期必须成对
  const [resetResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/audit-logs?') && !response.url().includes('action='),
    ),
    page.getByTestId('audit-reset').click(),
  ])
  expect(resetResponse.status()).toBe(200)
  await page.getByTestId('audit-from').fill(todayInZone())
  await page.getByTestId('audit-search').click()
  await expect(page.getByTestId('audit-filter-error')).toContainText('请同时选择开始日期和结束日期')
})

test('退出登录需要二次确认，确认后清除会话并回到登录页', async ({ page }) => {
  await loginAs(page, fixtures.admins.super.username, fixtures.password)
  await expect(page.getByRole('heading', { name: '数据概览', level: 2 })).toBeVisible()

  await page.getByTestId('logout-button').click()
  const dialog = page.getByRole('alertdialog', { name: '退出登录' })
  await expect(dialog).toBeVisible()
  await dialog.getByTestId('confirm-cancel').click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/#\/dashboard$/)

  await page.getByTestId('logout-button').click()
  await page.getByTestId('confirm-ok').click()
  await expect(page).toHaveURL(/#\/login$/)
  await expect(page.getByRole('heading', { name: '欢迎回来' })).toBeVisible()
  const session = await page.evaluate(() => window.sessionStorage.getItem('ledger.admin.session'))
  expect(session).toBeNull()

  await page.goto('/#/dashboard')
  await expect(page).toHaveURL(/#\/login(?:\?.*)?$/)
})

test('会话在服务端失效后，下一次请求返回 401 会自动清理会话并回到登录页', async ({ page }) => {
  await loginAs(page, fixtures.admins.analyst.username, fixtures.password)
  await expect(page.getByRole('heading', { name: '数据概览', level: 2 })).toBeVisible()
  await expect(page.getByTestId('kpi-total-users')).toContainText('累计注册用户')

  await fixtures.revokeAdminSessions(fixtures.admins.analyst.id)
  await page.getByTestId('dashboard-refresh').click()

  await expect(page).toHaveURL(/#\/login\?redirect=(%2F|\/)dashboard/)
  await expect(
    page.locator('[role="status"]').filter({ hasText: '登录状态已失效，请重新登录' }),
  ).toBeVisible()
  const session = await page.evaluate(() => window.sessionStorage.getItem('ledger.admin.session'))
  expect(session).toBeNull()
})

test('窄屏下可通过抽屉打开导航并跳转页面', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await loginAs(page, fixtures.admins.super.username, fixtures.password)
  await expect(page.getByRole('heading', { name: '数据概览', level: 2 })).toBeVisible()

  await expect(page.locator('aside[aria-label="桌面侧栏"]')).toBeHidden()
  await page.getByTestId('open-nav').click()
  const mobileNav = page.locator('aside[aria-label="移动端导航"]')
  await expect(mobileNav).toBeVisible()
  await mobileNav.getByTestId('nav-mobile-users').click()
  await expect(page).toHaveURL(/#\/users$/)
  await expect(mobileNav).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '用户管理', level: 2 })).toBeVisible()
})
