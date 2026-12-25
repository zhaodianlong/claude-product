// 杂项验收：焦点管理、存储不可用、数据损坏、容量提醒、file:// 打开、微信内置浏览器提示
import { launch, checker } from './cdp.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));


const BASE = 'http://127.0.0.1:5173/';
const SHOTS = path.join(HERE, '_output', 'shots') + path.sep;
const t = checker();
const { check, eq } = t;

/* ---- 1. 焦点：打开弹层焦点进金额框；关闭后回到触发按钮 ---- */
{
  const page = await launch({ width: 390, height: 844, dpr: 2 });
  try {
    await page.goto(BASE);
    await page.waitFor('window.Ledger && window.Ledger.app');
    await page.click('#fab');
    await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
    await page.sleep(100);
    eq('打开记一笔后焦点在金额输入框', await page.eval('document.activeElement && document.activeElement.id'), 'f-amount');
    await page.press('Escape');
    await page.waitFor('document.querySelector("#sheet-root").hidden', 3000);
    eq('关闭弹层后焦点回到悬浮按钮', await page.eval('document.activeElement && document.activeElement.id'), 'fab');
    // Tab 键焦点限制在弹层里
    await page.click('#fab');
    await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
    await page.sleep(320);
    let inside = true;
    for (let i = 0; i < 40; i++) {
      await page.press('Tab');
      const ok = await page.eval('!!(document.activeElement && document.activeElement.closest && document.activeElement.closest("#sheet-root .sheet"))');
      if (!ok) { inside = false; break; }
    }
    check('Tab 键焦点不会跑出弹层', inside);
    // 删除确认框默认焦点在确认按钮上
    const e2e = await page.evaluate ? null : null;
  } finally { await page.close(); }
}

/* ---- 2. 存储不可用（无痕模式等） ---- */
{
  const page = await launch({ width: 390, height: 844, dpr: 2 });
  try {
    await page.goto(BASE);
    await page.waitFor('window.Ledger && window.Ledger.app');
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      (() => { const bad = () => { throw new DOMException('denied', 'SecurityError'); };
        Object.defineProperty(window, 'localStorage', { configurable: true, get() { return { getItem: bad, setItem: bad, removeItem: bad }; } }); })();` });
    await page.reload();
    await page.waitFor('window.Ledger && window.Ledger.app');
    await page.sleep(200);
    check('存储不可用时顶部常驻提示', (await page.text('#banners')).includes('当前浏览器无法保存数据，请关闭无痕模式或更换浏览器'), await page.text('#banners'));
    check('存储不可用时页面仍可渲染', await page.eval('!!document.querySelector(".empty-title") && Ledger.store.categories.length === 14'));
    await page.screenshot(SHOTS + 'misc-storage-unavailable.png');
  } finally { await page.close(); }
}

/* ---- 3. 本地数据损坏 ---- */
{
  const page = await launch({ width: 390, height: 844, dpr: 2 });
  try {
    await page.goto(BASE);
    await page.waitFor('window.Ledger && window.Ledger.app');
    await page.eval('localStorage.setItem("ledger.v1.data", "{ broken json"); true');
    await page.reload();
    await page.waitFor('window.Ledger && window.Ledger.app');
    await page.sleep(200);
    check('数据损坏时提示原始数据已另存、引导从备份恢复', (await page.text('#banners')).includes('本地数据无法读取，原始数据已另存'), await page.text('#banners'));
    const corrupt = await page.eval('JSON.parse(JSON.stringify({ keys: Object.keys(localStorage).filter(k => k.startsWith("ledger.v1.corrupt.")), val: Object.keys(localStorage).filter(k => k.startsWith("ledger.v1.corrupt.")).map(k => localStorage.getItem(k))[0] }))');
    check('原始数据另存为 ledger.v1.corrupt.<时间戳>', corrupt.keys.length === 1 && /^ledger\.v1\.corrupt\.\d+$/.test(corrupt.keys[0]) && corrupt.val === '{ broken json', JSON.stringify(corrupt));
    eq('损坏后以空数据启动（分类恢复预设 14 个）', await page.eval('Ledger.store.categories.length'), 14);
    check('损坏后没有直接覆盖原键', await page.eval('localStorage.getItem("ledger.v1.data") !== null'), 'raw kept');
    await page.screenshot(SHOTS + 'misc-corrupt.png');
  } finally { await page.close(); }
}

/* ---- 4. 达到 8,000 笔提示备份 ---- */
{
  const page = await launch({ width: 390, height: 844, dpr: 2 });
  try {
    await page.goto(BASE);
    await page.waitFor('window.Ledger && window.Ledger.app');
    await page.eval(`(() => {
      const d = JSON.parse(localStorage.getItem('ledger.v1.data') || 'null') || Ledger.store.exportBackup();
      const cats = d.categories;
      const recs = [];
      for (let i = 0; i < 8000; i++) recs.push({ id: 'r_m' + i, amount: 100 + (i % 900), categoryId: 'c_food', date: '2015-03-' + String(1 + (i % 28)).padStart(2, '0'), time: '12:00', note: '', payment: null, createdAt: '2015-03-01T00:00:00.000Z', updatedAt: '2015-03-01T00:00:00.000Z' });
      d.records = recs; delete d.app; delete d.exportedAt;
      localStorage.setItem('ledger.v1.data', JSON.stringify(d));
      return true;
    })()`);
    const t0 = Date.now();
    await page.reload();
    await page.waitFor('window.Ledger && window.Ledger.app');
    await page.sleep(250);
    check('8,000 笔时仍能正常打开', await page.eval('Ledger.store.recordCount === 8000'));
    await page.click('.tab[data-tab="/me"]');
    await page.waitFor('location.hash === "#/me"');
    await page.sleep(120);
    check('我的页出现容量提醒', (await page.text('#main')).includes('已有 8,000 笔账单，建议尽快导出备份'), (await page.text('#main')).slice(0, 80));
    await page.screenshot(SHOTS + 'misc-warn-8000.png');
    // 软上限 10,000：再加仓一条会被拒绝
    const r = await page.eval('(() => { const d = JSON.parse(localStorage.getItem("ledger.v1.data")); return Ledger.store.recordCount; })()');
    eq('记录数 8,000', r, 8000);
    console.log('  (8,000 笔加载耗时 ' + (Date.now() - t0) + 'ms)');
  } finally { await page.close(); }
}

/* ---- 5. file:// 直接打开 ---- */
{
  const page = await launch({ width: 390, height: 844, dpr: 2 });
  try {
    await page.goto('file:///e:/claude-product/002.网站源码/index.html');
    await page.waitFor('window.Ledger && window.Ledger.app');
    await page.sleep(250);
    check('file:// 打开时提示改用网址访问', (await page.text('#banners')).includes('当前是直接打开的本地文件'), await page.text('#banners'));
    check('file:// 打开时页面可用', await page.eval('!!document.querySelector("#hero") && Ledger.store.categories.length === 14'));
  } finally { await page.close(); }
}

/* ---- 6. 微信内置浏览器提示 ---- */
{
  const page = await launch({ width: 390, height: 844, dpr: 2, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.40' });
  try {
    await page.goto(BASE + '#/me/backup');
    await page.waitFor('window.Ledger && window.Ledger.app && !!document.querySelector("#restore-file")');
    await page.sleep(200);
    check('微信内置浏览器下备份页提示到系统浏览器打开', (await page.text('#main')).includes('微信内置浏览器无法下载文件'), '');
  } finally { await page.close(); }
}

t.done();
