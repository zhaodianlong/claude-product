// 布局检查：320 / 390 / 430 / 768 / 1280 宽度下的溢出、几何与截图
import { launch, checker } from './cdp.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));


const SHOTS = path.join(HERE, '_output', 'shots') + path.sep;
const t = checker();
const { check } = t;

function sampleData() {
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const fmt = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = new Date();
  const day = (off) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + off); return fmt(d); };
  const month = (off) => { const d = new Date(today.getFullYear(), today.getMonth() + off, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
  const cats = [
    ['c_food', '餐饮', '🍜', '#DB4241'], ['c_grocery', '买菜', '🥬', '#269E5F'], ['c_transport', '交通', '🚌', '#288DD4'], ['c_shopping', '购物', '🛒', '#CA4BB5'],
    ['c_housing', '居住', '🏠', '#7D5EE0'], ['c_utilities', '水电燃气', '💡', '#B38F12'], ['c_telecom', '通讯', '📱', '#1397A3'], ['c_medical', '医疗', '💊', '#DB4241'],
    ['c_study', '学习', '📚', '#288DD4'], ['c_entertainment', '娱乐', '🎮', '#DC701C'], ['c_fashion', '服饰美容', '👗', '#CA4BB5'], ['c_gifts', '人情', '🎁', '#DC701C'],
    ['c_pet', '宠物', '🐾', '#269E5F'], ['c_other', '其他', '📦', '#8A9099'],
  ];
  const categories = cats.map((c, i) => ({ id: c[0], name: c[1], icon: c[2], color: c[3], order: i + 1, preset: true }));
  const rows = [
    [3200, 'c_food', day(0), '午餐 牛肉面'], [400, 'c_transport', day(0), '地铁'], [120, 'c_grocery', day(0), '水果'],
    [6330, 'c_grocery', day(-1), '晚饭食材'], [8900, 'c_shopping', day(-1), '超市日用品'], [4205, 'c_transport', day(-2), '打车回家'],
    [2300, 'c_food', day(-3), '下午茶 奶茶和蛋糕'], [52000, 'c_housing', day(-4), '水电燃气缴费'], [15800, 'c_fashion', day(-5), '换季卫衣'],
    [9900, 'c_entertainment', day(-8), '电影票两张'], [1800, 'c_grocery', day(-9), '菜市场'], [3000, 'c_telecom', day(-11), '话费充值'],
    [4500, 'c_food', day(-12), '朋友聚餐 AA'], [6800, 'c_medical', day(-15), '感冒药'], [3500, 'c_study', day(-16), '买书'], [6500, 'c_pet', day(-18), '猫粮'],
    [20000, 'c_gifts', day(-20), '生日礼物 红包'], [2200, 'c_food', day(-22), '早餐 豆浆油条'], [9500, 'c_shopping', day(-25), '数据线 充电器'],
    [4800, 'c_utilities', day(-27), '水费'], [100000, 'c_housing', day(-30), '房租'],
    [6800, 'c_food', month(-1) + '-03', '上月聚餐'], [28500, 'c_shopping', month(-1) + '-09', '上月买鞋'], [32000, 'c_other', month(-1) + '-18', ''],
  ];
  const records = rows.map((r, i) => ({
    id: 'r_seed' + i + 'abcd', amount: r[0], categoryId: r[1], date: r[2], time: pad(9 + (i % 12)) + ':' + pad((i * 7) % 60),
    note: r[3], payment: null, createdAt: new Date(Date.now() - (rows.length - i) * 60000).toISOString(), updatedAt: new Date(Date.now() - (rows.length - i) * 60000).toISOString(),
  }));
  return { schemaVersion: 1, records, categories, settings: { lastCategoryId: 'c_food', lastPayment: null, lastBackupAt: null } };
}

const viewports = [
  { name: '320', width: 320, height: 568, dpr: 2, mobile: true },
  { name: '390', width: 390, height: 844, dpr: 2, mobile: true },
  { name: '430', width: 430, height: 932, dpr: 3, mobile: true },
  { name: '768', width: 768, height: 1024, dpr: 1, mobile: true },
  { name: '1280', width: 1280, height: 900, dpr: 1, mobile: false },
];

for (const vp of viewports) {
  const page = await launch({ width: vp.width, height: vp.height, dpr: vp.dpr });
  try {
    await page.goto('http://127.0.0.1:5173/');
    await page.waitFor('window.Ledger && window.Ledger.app');
    await page.eval(`localStorage.setItem('ledger.v1.data', ${JSON.stringify(JSON.stringify(sampleData()))}); true`);
    await page.reload();
    await page.waitFor('window.Ledger && window.Ledger.app && !!document.querySelector("#hero")');
    await page.sleep(250);
    const m = await page.eval(`(() => {
      const de = document.documentElement;
      const app = document.querySelector('.app').getBoundingClientRect();
      const fab = document.querySelector('#fab').getBoundingClientRect();
      const tabs = document.querySelector('#tabs').getBoundingClientRect();
      const ov = document.querySelector('.overview').getBoundingClientRect();
      const lastRow = Array.from(document.querySelectorAll('.row')).pop().getBoundingClientRect();
      return { sw: de.scrollWidth, iw: window.innerWidth, appW: app.width, appL: app.left, fabR: fab.right, fabB: fab.bottom, tabT: tabs.top, fabTop: fab.top, tabW: tabs.width, tabL: tabs.left, ovH: ov.height, ovW: ov.width };
    })()`);
    check(`${vp.name}: 无横向溢出`, m.sw <= m.iw, JSON.stringify(m));
    check(`${vp.name}: 内容区不宽于 480`, m.appW <= 480.5, m.appW);
    check(`${vp.name}: 手机/平板内容居中`, Math.abs((m.appL + m.appW / 2) - m.iw / 2) <= 1, m);
    check(`${vp.name}: 悬浮按钮在内容区内`, m.fabR <= m.appL + m.appW + 0.5 && m.fabR <= m.iw, JSON.stringify(m));
    check(`${vp.name}: 悬浮按钮在底部导航上方`, m.fabB <= m.tabT + 0.5 && m.fabTop >= 0, JSON.stringify(m));
    check(`${vp.name}: 底部导航与内容区同宽居中`, Math.abs(m.tabW - Math.min(vp.width, 480)) <= 0.5 && Math.abs((m.tabL + m.tabW / 2) - m.iw / 2) <= 0.5, JSON.stringify(m));
    if (['320', '390', '1280'].includes(vp.name)) {
      await page.screenshot(SHOTS + `layout-${vp.name}-bills.png`, { fullPage: vp.name !== '1280' });
    }
    // 大字金额：合计约 1,234,567.89
    await page.eval(`(() => { const d = JSON.parse(localStorage.getItem('ledger.v1.data')); const y = Ledger.util.today(); for (let i = 0; i < 3; i++) d.records.push({ id: 'r_big' + i, amount: 99999999, categoryId: 'c_food', date: y, time: '10:0' + i, note: '', payment: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }); localStorage.setItem('ledger.v1.data', JSON.stringify(d)); return true; })()`);
    await page.reload();
    await page.waitFor('window.Ledger && window.Ledger.app && !!document.querySelector("#hero")');
    await page.sleep(200);
    const big = await page.eval(`(() => { const h = document.querySelector('#hero'); const ov = document.querySelector('.overview'); return { sw: document.documentElement.scrollWidth, iw: innerWidth, fs: getComputedStyle(h).fontSize, heroW: h.scrollWidth, heroBox: h.clientWidth, text: h.textContent, ovRight: ov.getBoundingClientRect().right, heroRight: h.getBoundingClientRect().right }; })()`);
    check(`${vp.name}: 超大金额不撑破布局`, big.sw <= big.iw && big.heroRight <= big.ovRight, JSON.stringify(big));
    check(`${vp.name}: 超大金额字号仍 ≥ 28px`, parseFloat(big.fs) >= 28, big.fs);
    if (['320', '390'].includes(vp.name)) await page.screenshot(SHOTS + `layout-${vp.name}-big.png`);
    // 统计页
    await page.click('.tab[data-tab="/stats"]');
    await page.waitFor('location.hash === "#/stats" && !!document.querySelector("#hero")');
    await page.sleep(150);
    check(`${vp.name}: 统计页无横向溢出`, await page.eval('document.documentElement.scrollWidth <= innerWidth'));
    if (['320', '1280'].includes(vp.name)) await page.screenshot(SHOTS + `layout-${vp.name}-stats.png`, { fullPage: vp.name === '320' });
    // 记一笔弹层
    await page.click('#fab');
    await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
    await page.sleep(350);
    const sheet = await page.eval(`(() => { const s = document.querySelector('.sheet').getBoundingClientRect(); const save = document.querySelector('#f-save').getBoundingClientRect(); const amount = document.querySelector('#f-amount').getBoundingClientRect(); return { top: s.top, bottom: s.bottom, vh: innerHeight, saveBottom: save.bottom, amountRight: amount.right, sw: document.documentElement.scrollWidth, iw: innerWidth }; })()`);
    check(`${vp.name}: 弹层完整在视口内`, sheet.top >= 0 && sheet.bottom <= sheet.vh + 0.5, JSON.stringify(sheet));
    check(`${vp.name}: 弹层内保存按钮可见`, sheet.saveBottom <= sheet.vh + 0.5, JSON.stringify(sheet));
    check(`${vp.name}: 弹层时无横向溢出`, sheet.sw <= sheet.iw);
    if (['320', '1280'].includes(vp.name)) await page.screenshot(SHOTS + `layout-${vp.name}-sheet.png`);
    const errs = page.logs.filter((l) => /error|exception/i.test(l));
    check(`${vp.name}: 无控制台错误`, errs.length === 0, JSON.stringify(errs));
  } finally {
    await page.close();
  }
}
t.done();
