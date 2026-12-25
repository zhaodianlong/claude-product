import { DEMO_PASSWORD, login, test, expect } from './support'

test('弹层焦点管理：打开聚焦、Tab 困在弹层内、Esc 关闭并归还焦点', async ({ page, testUser }) => {
  await login(page, testUser.account)
  const fab = page.locator('button[aria-label="记一笔"]')
  await fab.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(page.locator('#entry-amount')).toBeFocused()

  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab')
    const inside = await page.evaluate(() => {
      const panel = document.querySelector('[role="dialog"]')
      return Boolean(panel && document.activeElement && panel.contains(document.activeElement))
    })
    expect(inside, `tab step ${i + 1}`).toBe(true)
  }

  // 未填写内容时 Esc 直接关闭，并把焦点还给触发按钮
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(fab).toBeFocused()

  // 已输入金额时 Esc 先确认，取消确认后仍留在弹层
  await fab.click()
  await page.locator('#entry-amount').fill('18')
  await page.keyboard.press('Escape')
  const confirm = page.getByRole('alertdialog')
  await expect(confirm).toContainText('放弃这笔记录？')
  await page.keyboard.press('Escape')
  await expect(confirm).toBeHidden()
  await expect(dialog).toBeVisible()
  await expect(page.locator('#entry-amount')).toHaveValue('18')

  await dialog.getByRole('button', { name: '关闭' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '放弃' }).click()
  await expect(dialog).toBeHidden()
  await expect(fab).toBeFocused()
})

test('本地数据损坏时提示、另存原始内容并从空数据启动', async ({ page, session }) => {
  await page.addInitScript((sessionValue: string) => {
    window.localStorage.setItem('ledger.v1.data', '{broken-json')
    window.localStorage.removeItem('ledger.v1.session')
    window.sessionStorage.setItem('ledger.v1.session', sessionValue)
  }, JSON.stringify(session))
  await page.goto('/#/bills')
  const alert = page.getByRole('alert').filter({ hasText: '本机数据损坏' })
  await expect(alert).toBeVisible()
  await expect(page.getByText('本月还没有账单')).toBeVisible()

  const corrupt = await page.evaluate(() => {
    const keys: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key?.startsWith('ledger.v1.corrupt.')) keys.push(key)
    }
    return keys.map((key) => window.localStorage.getItem(key))
  })
  expect(corrupt).toEqual(['{broken-json'])
  expect(await page.evaluate(() => window.localStorage.getItem('ledger.v1.data'))).toBe('{broken-json')

  await alert.getByRole('link', { name: '去恢复' }).click()
  await expect(page).toHaveURL(/#\/me\/backup$/)
  await expect(
    page.locator('section[aria-label="本机数据概况"]').getByText('0 笔', { exact: true }),
  ).toBeVisible()

  await page.goto('/#/bills')
  await expect(page.getByRole('alert').filter({ hasText: '本机数据损坏' })).toBeVisible()
  await page.getByRole('button', { name: '关闭数据损坏提示' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '本机数据损坏' })).toHaveCount(0)
})

test('金额输入实时校验：0 与超上限拦截、第三位小数截断', async ({ page, testUser }) => {
  await login(page, testUser.account)
  await page.locator('button[aria-label="记一笔"]').click()
  const dialog = page.getByRole('dialog')
  const save = dialog.getByRole('button', { name: '保 存' })
  const amount = page.locator('#entry-amount')

  await amount.fill('0')
  await expect(page.locator('#amount-error')).toContainText('请输入大于 0 的有效金额')
  await expect(save).toBeDisabled()

  await amount.fill('1000000')
  await expect(amount).toHaveValue('1000000')
  await expect(page.locator('#amount-error')).toBeVisible()
  await expect(save).toBeDisabled()

  await amount.fill('-5')
  await expect(save).toBeDisabled()

  await amount.fill('1.234')
  await expect(amount).toHaveValue('1.23')
  await expect(save).toBeEnabled()

  await amount.fill('999999.99')
  await expect(save).toBeEnabled()

  await amount.fill('')
  await expect(page.locator('#amount-error')).toHaveCount(0)
  await expect(save).toBeDisabled()

  // 空白内容直接关闭，不弹确认
  await dialog.getByRole('button', { name: '关闭' }).click()
  await expect(dialog).toBeHidden()
})

test('保存接口失败时弹层保持打开并保留内容，恢复后可重试成功', async ({ page, testUser }) => {
  await login(page, testUser.account)
  await page.locator('button[aria-label="记一笔"]').click()
  const dialog = page.getByRole('dialog')
  await page.locator('#entry-amount').fill('10')
  await page.locator('#entry-note').fill('保留的内容')

  let failOnce = true
  await page.route('**/api/records', async (route) => {
    if (route.request().method() === 'POST' && failOnce) {
      failOnce = false
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({
          error: { code: 'INTERNAL_ERROR', message: '服务器内部错误，请稍后重试' },
        }),
      })
      return
    }
    await route.continue()
  })

  await dialog.getByRole('button', { name: '保 存' }).click()
  await expect(page.getByText('服务器内部错误，请稍后重试')).toBeVisible()
  await expect(dialog).toBeVisible()
  await expect(page.locator('#entry-amount')).toHaveValue('10')
  await expect(page.locator('#entry-note')).toHaveValue('保留的内容')

  await dialog.getByRole('button', { name: '保 存' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: /保留的内容/ })).toContainText('-¥ 10.00')
  await page.unroute('**/api/records')
})

test('本地存储不可用时给出提示，后端记账仍可正常保存', async ({ page, testUser }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = function setItem() {
      throw new DOMException('denied', 'SecurityError')
    }
  })
  await page.goto('/#/login')
  await page.locator('#input-account').fill(testUser.account)
  await page.locator('#input-password').fill(DEMO_PASSWORD)
  await page.getByRole('button', { name: '登 录' }).click()
  await expect(page).toHaveURL(/#\/bills$/)
  await expect(page.getByText('浏览器本地存储不可用，本次记录只保存在内存中，关闭页面后会丢失。')).toBeVisible()

  await page.locator('button[aria-label="记一笔"]').click()
  const dialog = page.getByRole('dialog')
  await page.locator('#entry-amount').fill('6.5')
  await dialog.getByRole('button', { name: '保 存' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: /-¥ 6.50/ })).toBeVisible()
})

test('微信内置浏览器提示改用系统浏览器，且不触发下载', async ({ browser, session }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN',
    userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 MicroMessenger/8.0.47',
  })
  const page = await context.newPage()
  await page.addInitScript((sessionValue: string) => {
    window.localStorage.removeItem('ledger.v1.session')
    window.sessionStorage.setItem('ledger.v1.session', sessionValue)
  }, JSON.stringify(session))
  await page.goto('http://127.0.0.1:5179/#/me/backup')
  await expect(page.getByText('微信内置浏览器无法下载文件，请复制链接到系统浏览器中打开后再备份。')).toBeVisible()

  let downloaded = false
  page.on('download', () => {
    downloaded = true
  })
  await page.getByRole('button', { name: '导出备份' }).click()
  await expect(page.getByText('请在系统浏览器中打开后再备份')).toBeVisible()
  await page.waitForTimeout(300)
  expect(downloaded).toBe(false)
  await context.close()
})

test('运行时不请求任何外部 CDN 资源', async ({ page, testUser }) => {
  const external: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '127.0.0.1') {
      external.push(request.url())
    }
  })
  await login(page, testUser.account)
  await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '我的', exact: true }).click()
  await page.getByRole('link', { name: /关于与帮助/ }).click()
  await page.waitForLoadState('networkidle')
  expect(external).toEqual([])
})
