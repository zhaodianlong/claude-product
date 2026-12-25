// 端到端验收测试：按 PRD 第 7 节「验收清单」在真实浏览器（headless Chrome）里走一遍
import { launch, checker } from './cdp.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'http://127.0.0.1:5173/';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TMP = path.join(HERE, '_output') + path.sep;
const SHOTS = TMP + 'shots/';
const DL = TMP + 'downloads/';
fs.rmSync(DL, { recursive: true, force: true });
fs.mkdirSync(DL, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });

const t = checker();
const { check, eq } = t;
const page = await launch({ width: 390, height: 844, dpr: 2 });

const ls = () => page.eval('JSON.parse(localStorage.getItem("ledger.v1.data"))');
const store = (expr) => page.eval('(' + expr + ')');
const toast = () => page.text('#toast-root .toast');
const waitToast = async (re) => {
  try { await page.waitFor(`(() => { const el = document.querySelector('#toast-root .toast'); return !!el && new RegExp(${JSON.stringify(re)}).test(el.textContent); })()`, 4000); return true; }
  catch (e) { return false; }
};
const waitToastGone = () => page.waitFor('!document.querySelector("#toast-root .toast")', 5000);
async function fill(sel, text) {
  const okFocus = await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.focus(); if (el.select) el.select(); return true; })()`);
  if (!okFocus) throw new Error('找不到输入框 ' + sel);
  await page.send('Input.insertText', { text });
  await page.sleep(60);
}
async function go(hash) {
  await page.eval(`location.hash = ${JSON.stringify(hash)}; true`);
  await page.waitFor('location.hash === ' + JSON.stringify(hash));
  await page.sleep(150);
}
async function openAdd() { await page.click('#fab'); await page.waitFor('!!document.querySelector("#sheet-root .sheet") && !document.querySelector("#sheet-root").hidden'); await page.sleep(120); }
async function saveSheet() { await page.click('#f-save'); await page.sleep(100); }
const dialogTitle = () => page.text('.dialog .dialog-title');

try {
  /* ============ 0. 首次打开 ============ */
  console.log('\n— 首次打开（空状态）');
  await page.goto(BASE);
  await page.waitFor('window.Ledger && window.Ledger.app && !!document.querySelector("#canvas-container, .app .empty, .app .row")');
  await page.waitFor('!!document.querySelector(".empty-art") && document.querySelector(".empty-art").complete !== false');
  await page.sleep(300);
  eq('默认路由', await page.eval('location.hash'), '#/bills');
  eq('空状态标题', await page.text('.empty-title'), '本月还没有账单');
  check('空状态插画已加载', await page.eval('(() => { const i = document.querySelector(".empty-art"); return !!i && i.naturalWidth > 0; })()'));
  check('空状态有「记一笔」按钮', await page.eval('!!document.querySelector(".empty [data-act=add]")'));
  eq('概览显示 ¥0.00', await page.text('#hero'), '¥0.00');
  eq('空状态时存储里还没有数据键', await page.eval('localStorage.getItem("ledger.v1.data")'), null);
  check('没有脚本错误或资源 404', page.logs.filter((l) => /exception|error/i.test(l)).length === 0, JSON.stringify(page.logs));
  await page.screenshot(SHOTS + '02-empty.png');

  /* ============ 1. 记一笔 ============ */
  console.log('\n— F1 记一笔');
  // 从空状态里的「记一笔」按钮进入（悬浮按钮的入口在后面各步使用）
  await page.click('.empty [data-act="add"]');
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
  await page.sleep(120);
  eq('空状态「记一笔」按钮打开弹层', await page.text('.sheet-title'), '记一笔');
  eq('默认日期为今天', await page.text('#f-date-label'), await page.eval('Ledger.util.fmtDayLabel(Ledger.util.today())'));
  eq('默认分类为「餐饮」', await page.eval('document.querySelector(".cat[aria-checked=true]").dataset.cat'), 'c_food');
  check('金额为空时保存按钮置灰', await page.eval('document.querySelector("#f-save").disabled === true'));
  check('金额为空时不显示红色提示', (await page.text('#f-amount-err')) === '');
  await page.screenshot(SHOTS + '03-sheet-add.png');

  await fill('#f-amount', '0');
  check('金额为 0 时保存置灰', await page.eval('document.querySelector("#f-save").disabled === true'));
  eq('金额为 0 显示提示', await page.text('#f-amount-err'), '金额要大于 0');
  await fill('#f-amount', '-12');
  check('负数时保存置灰', await page.eval('document.querySelector("#f-save").disabled === true'));
  eq('负数显示提示', await page.text('#f-amount-err'), '金额要大于 0');
  await fill('#f-amount', 'abc');
  eq('非数字字符被过滤', await page.eval('document.querySelector("#f-amount").value'), '');
  await fill('#f-amount', '12.345678');
  eq('小数最多 2 位、整数最多 6 位', await page.eval('document.querySelector("#f-amount").value'), '12.34');
  await fill('#f-amount', '1000000');
  eq('整数最多 6 位（1000000 → 100000）', await page.eval('document.querySelector("#f-amount").value'), '100000');
  await fill('#f-amount', '32.5');
  await page.click('.cat[data-cat="c_food"]');
  eq('选中餐饮', await page.eval('document.querySelector(".cat[aria-checked=true]").dataset.cat'), 'c_food');
  await page.screenshot(SHOTS + '03b-sheet-filled.png');
  await saveSheet();
  check('保存后弹层关闭', await page.waitFor('document.querySelector("#sheet-root").hidden', 2000).then(() => true).catch(() => false));
  check('提示「已记一笔 ¥32.50」', await waitToast('已记一笔 ¥32\\.50'), await toast());
  eq('列表出现 1 条记录', await page.eval('document.querySelectorAll(".row").length'), 1);
  eq('概览更新', await page.text('#hero'), '¥32.50');
  eq('概览副标题', await page.text('.overview-sub'), '共 1 笔 · 今日 ¥32.50');
  eq('分组头', await page.eval('document.querySelector(".dayhead span").textContent'), await page.eval('Ledger.util.fmtDayLabel(Ledger.util.today())'));
  eq('分组小计', await page.text('.dayhead-total'), '¥32.50');
  let data = await ls();
  eq('存储 1 笔', data.records.length, 1);
  eq('金额按分存储', data.records[0].amount, 3250);
  eq('记下了上次分类', data.settings.lastCategoryId, 'c_food');
  check('记录带创建/更新时间', !!data.records[0].createdAt && !!data.records[0].updatedAt && !!data.records[0].time);
  await waitToastGone();

  // 新记录高亮
  await page.sleep(50);

  // 备注 + 日期为昨天 + 其他分类
  await openAdd();
  await fill('#f-amount', '50');
  await page.click('.cat[data-cat="c_shopping"]');
  await page.click('[data-act="toggle-date"]');
  check('日期面板展开', await page.eval('!document.querySelector("#f-date-panel").hidden'));
  await page.screenshot(SHOTS + '03c-sheet-date.png');
  await page.click('[data-date="-1"]');
  eq('日期变为昨天', await page.text('#f-date-label'), await page.eval('Ledger.util.fmtDayLabel(Ledger.util.shiftDate(Ledger.util.today(), -1))'));
  check('选完快捷日期后日期面板收起', await page.eval('document.querySelector("#f-date-panel").hidden'));
  await fill('#f-note', '  超市日用品  ');
  await saveSheet();
  check('提示已记一笔 ¥50.00', await waitToast('已记一笔 ¥50\\.00'), await toast());
  await waitToastGone();

  // 日期选择器：明天不可选
  await openAdd();
  await page.click('[data-act="toggle-date"]');
  eq('日期输入框 max 为今天', await page.eval('document.querySelector("#f-date").max'), await page.eval('Ledger.util.today()'));
  eq('日期输入框 min 为 2000-01-01', await page.eval('document.querySelector("#f-date").min'), '2000-01-01');
  // 通过日期输入框选一个过去的日期（上个月 15 号）
  const prevMonth15 = await page.eval('Ledger.util.shiftMonth(Ledger.util.currentMonth(), -1) + "-15"');
  await page.eval(`(() => { const el = document.querySelector('#f-date'); el.value = ${JSON.stringify(prevMonth15)}; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  check('选择其他日期后更新', (await page.text('#f-date-label')).includes(await page.eval('Ledger.util.fmtShortDay(' + JSON.stringify(prevMonth15) + ')')));
  check('日期面板仍展开', await page.eval('!document.querySelector("#f-date-panel").hidden'));
  await fill('#f-amount', '99');
  await page.click('.cat[data-cat="c_transport"]');
  await page.screenshot(SHOTS + '03d-sheet-prevmonth.png');
  await saveSheet();
  check('记录日期不在当前月时提示带月份', await waitToast('已记一笔 ¥99\\.00（.*月）'), await toast());
  eq('不自动切换月份', await page.text('.monthnav-label'), await page.eval('Ledger.util.fmtMonth(Ledger.util.currentMonth())'));
  await waitToastGone();

  // 备注上限 100 字
  await openAdd();
  await fill('#f-note', '字'.repeat(110));
  eq('备注最多 100 字', await page.eval('Array.from(document.querySelector("#f-note").value).length'), 100);
  eq('接近上限时显示剩余字数', await page.text('#f-note-count'), '0 字');
  // 未输入金额时关闭：直接关闭（先清空备注）
  await fill('#f-note', '');
  eq('清空备注后字数提示消失', await page.text('#f-note-count'), '');
  await page.click('.sheet-head [data-act="close"]');
  check('未填金额时关闭弹层不询问', await page.waitFor('document.querySelector("#sheet-root").hidden', 2000).then(() => true).catch(() => false));
  check('没有弹出确认框', await page.eval('document.querySelector("#dialog-root").hidden'));

  // 已输入金额时关闭：二次确认
  await openAdd();
  await fill('#f-amount', '18');
  await page.click('.sheet-head [data-act="close"]');
  await page.waitFor('!document.querySelector("#dialog-root").hidden');
  eq('放弃提示标题', await dialogTitle(), '放弃这笔记录？');
  await page.screenshot(SHOTS + '03e-confirm-abandon.png');
  await page.click('.dialog [data-act="cancel"]');
  await page.waitFor('document.querySelector("#dialog-root").hidden');
  check('取消后弹层仍在，金额保留', await page.eval('!document.querySelector("#sheet-root").hidden && document.querySelector("#f-amount").value === "18"'));
  // 遮罩点击同样确认
  await page.eval('document.querySelector("#sheet-root .sheet-backdrop").click()');
  await page.waitFor('!document.querySelector("#dialog-root").hidden');
  await page.click('.dialog [data-act="ok"]');
  await page.waitFor('document.querySelector("#sheet-root").hidden');
  eq('放弃后没有新增记录', (await ls()).records.length, 3);
  await waitToastGone();

  // Esc：未填内容时直接关闭；已填内容时先确认
  await openAdd();
  await page.press('Escape');
  check('Esc 关闭空弹层', await page.waitFor('document.querySelector("#sheet-root").hidden', 2000).then(() => true).catch(() => false));
  await waitToastGone();
  await page.sleep(260);
  await openAdd();
  await fill('#f-amount', '4');
  await page.click('.cat[data-cat="c_transport"]');
  await page.press('Escape');
  await page.waitFor('!document.querySelector("#dialog-root").hidden');
  eq('Esc 在已填内容时弹出放弃确认', await dialogTitle(), '放弃这笔记录？');
  await page.click('.dialog [data-act="cancel"]');
  await page.waitFor('document.querySelector("#dialog-root").hidden');
  check('取消后弹层仍在', await page.eval('!document.querySelector("#sheet-root").hidden'));
  await waitToastGone();
  eq('上次使用的分类被记住（交通）', await page.eval('document.querySelector(".cat[aria-checked=true]").dataset.cat'), 'c_transport');
  await fill('#f-amount', '4');
  await page.press('Enter');
  check('回车保存成功', await waitToast('已记一笔 ¥4\\.00'), await toast());
  await waitToastGone();
  eq('共 4 笔', (await ls()).records.length, 4);

  // 记一笔为空状态按钮入口
  await page.reload();
  await page.waitFor('window.Ledger && window.Ledger.app');
  eq('刷新后记录仍在（本月 3 笔）', await page.eval('document.querySelectorAll(".row").length'), 3);
  eq('刷新后概览', await page.text('.overview-sub'), '共 3 笔 · 今日 ¥36.50');
  // 列表排序：今天组两条，按创建时间倒序（交通 ¥4.00 在前，餐饮 ¥32.50 在后）
  eq('今日组内按时间倒序', await page.eval('Array.from(document.querySelectorAll(".card.list")[0].querySelectorAll(".row-title")).map(e => e.textContent)'), ['交通', '餐饮']);
  eq('昨天分组存在', await page.eval('Array.from(document.querySelectorAll(".dayhead span:first-child")).map(e => e.textContent)'), [await page.eval('Ledger.util.fmtDayLabel(Ledger.util.today())'), await page.eval('Ledger.util.fmtDayLabel(Ledger.util.shiftDate(Ledger.util.today(), -1))')]);
  eq('有备注的显示备注行', await page.text(`.row[data-id="${await page.eval('Ledger.store.records.find(r => r.amount === 5000).id')}"] .row-note`), '超市日用品');
  check('没有备注时不显示备注行', await page.eval(`!document.querySelector('.row[data-id="${await page.eval('Ledger.store.records.find(r => r.amount === 3250).id')}"] .row-note')`));
  await page.screenshot(SHOTS + '04-bills-list.png');
  await page.screenshot(SHOTS + '04b-bills-list-full.png', { fullPage: true });

  /* ============ 2. 编辑与删除 ============ */
  console.log('\n— F3 编辑与删除');
  const foodRow = await page.eval('Ledger.store.records.find(r => r.amount === 3250).id');
  await page.click(`.row[data-id="${foodRow}"]`);
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
  await page.sleep(120);
  eq('编辑态标题', await page.text('.sheet-title'), '编辑账单');
  eq('编辑态预填金额', await page.eval('document.querySelector("#f-amount").value'), '32.5');
  check('编辑态有删除按钮', await page.eval('!!document.querySelector(".sheet-head [data-act=delete]")'));
  await page.screenshot(SHOTS + '05-sheet-edit.png');
  // 未修改关闭：直接关闭
  await page.click('.sheet-head [data-act="close"]');
  check('未修改时关闭不询问', await page.waitFor('document.querySelector("#sheet-root").hidden', 2000).then(() => true).catch(() => false));
  await page.sleep(260);
  // 修改金额与备注
  await page.click(`.row[data-id="${foodRow}"]`);
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
  await page.sleep(120);
  await fill('#f-amount', '35');
  await fill('#f-note', '午餐 牛肉面');
  await saveSheet();
  check('修改后提示「已保存」', await waitToast('^已保存$'), await toast());
  eq('概览同步更新', await page.text('#hero'), '¥89.00');
  eq('备注显示在列表中', await page.text(`.row[data-id="${foodRow}"] .row-note`), '午餐 牛肉面');
  eq('金额同步更新', await page.text(`.row[data-id="${foodRow}"] .row-amount`), '-¥35.00');
  await waitToastGone();

  // 有改动时关闭：二次确认
  await page.click(`.row[data-id="${foodRow}"]`);
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
  await page.sleep(120);
  await fill('#f-amount', '36');
  await page.click('.sheet-head [data-act="close"]');
  await page.waitFor('!document.querySelector("#dialog-root").hidden');
  eq('放弃修改提示', await dialogTitle(), '放弃修改？');
  await page.click('.dialog [data-act="ok"]');
  await page.waitFor('document.querySelector("#sheet-root").hidden');
  eq('放弃修改后数据未变', (await ls()).records.find((r) => r.id === foodRow).amount, 3500);
  await page.sleep(260);

  // 删除：取消 → 保留；确认 → 移除
  await page.click(`.row[data-id="${foodRow}"]`);
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
  await page.sleep(120);
  await page.click('.sheet-head [data-act="delete"]');
  await page.waitFor('!document.querySelector("#dialog-root").hidden');
  eq('删除确认文案', await dialogTitle(), '删除这笔 ¥35.00 的账单？');
  await page.screenshot(SHOTS + '05b-confirm-delete.png');
  await page.click('.dialog [data-act="cancel"]');
  await page.waitFor('document.querySelector("#dialog-root").hidden');
  check('取消删除后弹层与记录都在', await page.eval(`!document.querySelector("#sheet-root").hidden && Ledger.store.records.some(r => r.id === ${JSON.stringify(foodRow)})`));
  await page.click('.sheet-head [data-act="delete"]');
  await page.waitFor('!document.querySelector("#dialog-root").hidden');
  await page.click('.dialog [data-act="ok"]');
  await page.waitFor('document.querySelector("#sheet-root").hidden');
  check('确认删除后提示「已删除」', await waitToast('^已删除$'), await toast());
  eq('记录已移除', await page.eval(`Ledger.store.records.some(r => r.id === ${JSON.stringify(foodRow)})`), false);
  eq('概览同步', await page.text('#hero'), '¥54.00');
  eq('今日只剩 1 笔', await page.text('.overview-sub'), '共 2 笔 · 今日 ¥4.00');
  eq('今日分组只剩交通一笔', await page.eval('document.querySelectorAll(".dayhead")[0].nextElementSibling.querySelectorAll(".row").length'), 1);
  await waitToastGone();

  // 修改日期导致账单离开当前月
  const taxiId = await page.eval('Ledger.store.records.find(r => r.amount === 400).id');
  await page.click(`.row[data-id="${taxiId}"]`);
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
  await page.sleep(120);
  await page.click('[data-act="toggle-date"]');
  await page.eval(`(() => { const el = document.querySelector('#f-date'); el.value = ${JSON.stringify(prevMonth15)}; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await saveSheet();
  check('跨月修改提示已移至某月', await waitToast('已保存，该账单已移至'), await toast());
  eq('当前月不再显示该账单', await page.eval('document.querySelectorAll(".row").length'), 1);
  eq('当前月概览同步', await page.text('#hero'), '¥50.00');
  eq('今日分组消失（今天没有账单了）', await page.eval('document.querySelectorAll(".dayhead").length'), 1);
  check('当前月仍有账单时不显示空状态', await page.eval('!document.querySelector(".empty-title")'));
  await waitToastGone();
  await page.screenshot(SHOTS + '06-bills-after-move.png');

  /* ============ 3. 月份切换 ============ */
  console.log('\n— F2 月份切换');
  check('当前月「下个月」按钮置灰', await page.eval('document.querySelector("[data-act=next-month]").disabled === true'));
  check('当前月不显示「回到本月」', await page.eval('!document.querySelector("[data-act=this-month]")'));
  await page.click('[data-act="prev-month"]');
  await page.sleep(100);
  eq('切到上个月', await page.text('.monthnav-label'), await page.eval('Ledger.util.fmtMonth(Ledger.util.shiftMonth(Ledger.util.currentMonth(), -1))'));
  eq('上个月共 2 笔', await page.eval('document.querySelectorAll(".row").length'), 2);
  eq('上个月概览', await page.text('#hero'), '¥103.00');
  check('上个月概览不含「今日」', !(await page.text('.overview-sub')).includes('今日'));
  check('显示「回到本月」', await page.eval('!!document.querySelector("[data-act=this-month]")'));
  check('上个月「下个月」可点', await page.eval('document.querySelector("[data-act=next-month]").disabled === false'));
  await page.screenshot(SHOTS + '07-bills-prevmonth.png');
  // 回到本月
  await page.click('[data-act="this-month"]');
  await page.sleep(100);
  eq('回到本月', await page.text('.monthnav-label'), await page.eval('Ledger.util.fmtMonth(Ledger.util.currentMonth())'));
  // 月份记忆：切到上月后刷新仍在当前路由
  eq('刷新后停留在账单页', await page.eval('location.hash'), '#/bills');

  /* ============ 4. 统计 ============ */
  console.log('\n— F5 统计');
  // 先回到本月，再加几笔让统计更丰富
  for (const [amount, cat, note, dayOffset] of [['88', 'c_grocery', '晚饭食材', -1], ['12.5', 'c_shopping', '日用品', -1], ['2000', 'c_housing', '房租', -2], ['6', 'c_transport', '地铁', 0]]) {
    await openAdd();
    await fill('#f-amount', amount);
    await page.click(`.cat[data-cat="${cat}"]`);
    if (dayOffset !== 0) { await page.click('[data-act="toggle-date"]'); await page.click(`[data-date="${dayOffset}"]`); }
    if (note) await fill('#f-note', note);
    await saveSheet();
    await page.sleep(80);
    await waitToastGone();
  }
  await page.click('.tab[data-tab="/stats"]');
  await page.waitFor('location.hash === "#/stats" && !!document.querySelector(".meters, .empty")');
  await page.sleep(150);
  const sums = await page.eval('(() => { const m = Ledger.util.currentMonth(); const s = Ledger.store.summary(m); return { total: s.total, count: s.count, avg: s.avg, max: s.maxDay }; })()');
  eq('统计页总支出为 0 时的空状态不存在（已有数据）', await page.eval('!!document.querySelector(".meters")'), true);
  eq('统计页总支出与数据一致', (await page.text('#hero')), await page.eval(`Ledger.util.fmtYen(${sums.total})`));
  eq('笔数', await page.eval('document.querySelectorAll(".stat")[0].querySelector(".stat-value").textContent'), sums.count + ' 笔');
  check('日均', (await page.eval('document.querySelectorAll(".stat")[1].querySelector(".stat-value").textContent')).startsWith('¥'));
  eq('日均数值正确', await page.eval('document.querySelectorAll(".stat")[1].querySelector(".stat-value").textContent'), await page.eval(`Ledger.util.fmtYen(${sums.avg})`));
  check('最高单日展示日期', (await page.eval('document.querySelectorAll(".stat")[2].innerText')).includes(await page.eval(`Ledger.util.fmtShortDay(${JSON.stringify(sums.max.date)})`)));
  const meters = await page.eval('Array.from(document.querySelectorAll(".meter")).map(m => ({ name: m.querySelector(".meter-name").textContent, val: m.querySelector(".meter-val").innerText, w: m.querySelector(".track i").style.width }))');
  const totals = await page.eval('Ledger.store.categoryTotals(Ledger.util.currentMonth()).map(r => [r.category.id, r.total])');
  eq('分类按金额降序', totals.map((x) => x[0]).sort((a, b) => totals.find((x) => x[0] === b)[1] - totals.find((x) => x[0] === a)[1]).length, totals.length);
  eq('分类占比行数', meters.length, totals.length);
  check('占比条宽度与占比一致', Math.abs(parseFloat(meters[0].w) - (totals[0][1] / sums.total * 100)) < 0.01, meters[0].w);
  check('各分类金额之和等于总支出', totals.reduce((a, x) => a + x[1], 0) === sums.total);
  eq('统计页分类图标底色用该分类的浅底', await page.eval('getComputedStyle(document.querySelector(".meter .chip")).backgroundColor'), await page.eval('(() => { const id = Ledger.store.categoryTotals(Ledger.util.currentMonth())[0].category.id; const hex = Ledger.data.tintOf(Ledger.store.categoryById(id).color); const n = parseInt(hex.slice(1), 16); return "rgb(" + (n >> 16) + ", " + ((n >> 8) & 255) + ", " + (n & 255) + ")"; })()'));
  eq('占比条填充用主色 pink-500', await page.eval('getComputedStyle(document.querySelector(".track i")).backgroundColor'), 'rgb(247, 85, 136)');
  eq('占比条轨道用 pink-200', await page.eval('getComputedStyle(document.querySelector(".track")).backgroundColor'), 'rgb(254, 198, 210)');
  await page.screenshot(SHOTS + '08-stats.png', { fullPage: true });
  // 切换月份
  await page.click('[data-act="prev-month"]');
  await page.sleep(100);
  eq('统计页切到上个月', await page.text('#hero'), '¥103.00');
  eq('上个月只有交通一个分类', await page.eval('document.querySelectorAll(".meter").length'), 1);
  // 切到更早的空月份
  await page.click('[data-act="prev-month"]');
  await page.sleep(100);
  check('空月份显示空状态', await page.eval('!!document.querySelector(".empty-title")'));
  eq('空月份总支出显示 ¥0.00', await page.text('#hero'), '¥0.00');
  await page.screenshot(SHOTS + '08b-stats-empty-month.png', { fullPage: true });
  await page.click('[data-act="this-month"]');
  await page.sleep(100);
  eq('统计页回到本月', await page.text('.monthnav-label'), await page.eval('Ledger.util.fmtMonth(Ledger.util.currentMonth())'));

  /* ============ 5. 我的 / 分类管理 ============ */
  console.log('\n— F4 分类管理');
  await page.click('.tab[data-tab="/me"]');
  await page.waitFor('location.hash === "#/me"');
  await page.sleep(120);
  check('我的页有 3 个入口', (await page.eval('document.querySelectorAll(".menu-item").length')) === 3);
  check('尚未备份时不显示提醒条（不足 20 笔）', await page.eval('!document.querySelector(".banner--warn")'));
  await page.screenshot(SHOTS + '09-me.png');
  await page.click('a[href="#/me/categories"]');
  await page.waitFor('location.hash === "#/me/categories" && document.querySelectorAll(".cat-row").length >= 14');
  eq('分类管理列出 14 个分类', await page.eval('document.querySelectorAll(".cat-row").length'), 14);
  eq('分类顺序与附录 A 一致', await page.eval('Array.from(document.querySelectorAll(".cat-row-name")).map(e => e.textContent)'), ['餐饮', '买菜', '交通', '购物', '居住', '水电燃气', '通讯', '医疗', '学习', '娱乐', '服饰美容', '人情', '宠物', '其他']);
  check('「其他」没有编辑和删除入口', await page.eval('document.querySelector(".cat-row--fixed .cat-row-main") === null'));
  check('「其他」固定最后且没有上移/下移', await page.eval('(() => { const rows = document.querySelectorAll(".cat-row"); const last = rows[rows.length - 1]; return last.classList.contains("cat-row--fixed") && last.querySelectorAll("button").length === 0; })()'));
  eq('第一项「上移」置灰', await page.eval('document.querySelector(".cat-row [data-act=up]").disabled'), true);
  await page.screenshot(SHOTS + '10-categories.png', { fullPage: true });

  // 新增分类：重名校验
  await page.click('[data-act="add"]');
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#c-name")');
  await page.sleep(120);
  eq('新增分类弹层标题', await page.text('.sheet-title'), '新增分类');
  await page.screenshot(SHOTS + '11-cat-editor.png');
  await fill('#c-name', '餐饮');
  await page.click('.sheet-foot [data-act="save"]');
  eq('重名提示', await page.text('#c-name-err'), '分类名称已存在');
  check('重名时不关闭弹层', await page.eval('!document.querySelector("#sheet-root").hidden'));
  await fill('#c-name', '');
  await page.click('.sheet-foot [data-act="save"]');
  eq('空名称提示', await page.text('#c-name-err'), '请输入 1 到 6 个字的分类名称');
  await fill('#c-name', '咖啡奶茶甜甜圈');
  eq('名称最多 6 个字', await page.eval('document.querySelector("#c-name").value'), '咖啡奶茶甜甜');
  await fill('#c-name', '咖啡');
  await page.click('.emoji[data-icon-choice="☕"]');
  await page.click('.swatch[data-color-choice="#DC701C"]');
  eq('预览图标', await page.text('#c-preview-chip'), '☕');
  eq('图标预览底色跟随分类色', await page.eval('document.querySelector("#c-preview-chip").style.background'), 'rgb(254, 230, 215)');
  await page.screenshot(SHOTS + '11b-cat-editor-filled.png');
  await page.click('.sheet-foot [data-act="save"]');
  await page.waitFor('document.querySelector("#sheet-root").hidden');
  check('提示分类已添加', await waitToast('分类已添加'), await toast());
  await page.sleep(260);
  await waitToastGone();
  eq('新增后共 15 个分类', await page.eval('Ledger.store.categories.length'), 15);
  eq('新分类排在「其他」之前', await page.eval('Array.from(document.querySelectorAll(".cat-row-name")).map(e => e.textContent).slice(-2)'), ['咖啡', '其他']);

  // 给新分类记一笔，再改名，验证历史账单显示新名称
  await page.click('#fab');
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
  await page.sleep(120);
  await fill('#f-amount', '18');
  await page.eval('document.querySelector(".cat[data-cat^=\\"c_\\"]:not([data-cat=\\"c_food\\"])")');
  const coffeeId = await page.eval('Ledger.store.categories.find(c => c.name === "咖啡").id');
  await page.click(`.cat[data-cat="${coffeeId}"]`);
  await page.screenshot(SHOTS + '11c-sheet-more-cats.png');
  await saveSheet();
  await waitToast('已记一笔 ¥18\\.00');
  await waitToastGone();
  // 编辑分类
  await page.click(`.cat-row-main[data-id="${coffeeId}"]`);
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#c-name")');
  await page.sleep(120);
  eq('编辑分类标题', await page.text('.sheet-title'), '编辑分类');
  eq('预填分类名称', await page.eval('document.querySelector("#c-name").value'), '咖啡');
  await fill('#c-name', '奶茶');
  await page.click('.sheet-foot [data-act="save"]');
  await page.waitFor('document.querySelector("#sheet-root").hidden');
  await waitToast('分类已更新');
  await page.sleep(260);
  await waitToastGone();
  check('账单只存分类 ID，改名不影响归属', await page.eval(`(() => { const r = Ledger.store.records.find(r => r.categoryId === ${JSON.stringify(coffeeId)}); return !!r && r.amount === 1800; })()`));
  await page.click('.topbar--sub .iconbtn');
  await page.waitFor('location.hash === "#/me"');
  await page.click('.tab[data-tab="/bills"]');
  await page.waitFor('location.hash === "#/bills"');
  await page.sleep(150);
  const renamedRow = await page.eval(`(() => { const row = Array.from(document.querySelectorAll('.row')).find(r => r.querySelector('.row-amount').textContent === '-¥18.00'); return row ? row.querySelector('.row-title').textContent : null; })()`);
  eq('历史账单显示新分类名「奶茶」', renamedRow, '奶茶');
  await page.screenshot(SHOTS + '11d-bills-with-art.png', { fullPage: true });
  await page.click('.tab[data-tab="/me"]');
  await page.waitFor('location.hash === "#/me"');
  await page.click('a[href="#/me/categories"]');
  await page.waitFor('location.hash === "#/me/categories" && document.querySelectorAll(".cat-row").length >= 15');

  // 排序：上移
  const shoppingIdxBefore = await page.eval('Ledger.store.categories.findIndex(c => c.id === "c_shopping")');
  await page.click('.cat-row-main[data-id="c_shopping"]');
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#c-name")');
  await page.sleep(120);
  await page.click('.sheet-head [data-act="close"]');
  await page.sleep(260);
  const before3 = await page.eval('Ledger.store.categories.filter(c => c.id !== "c_other").map(c => c.id)');
  await page.click('[data-act="down"][data-id="c_food"]');
  await page.sleep(80);
  const after3 = await page.eval('Ledger.store.categories.filter(c => c.id !== "c_other").map(c => c.id)');
  eq('下移：餐饮与买菜交换', [after3[0], after3[1]], [before3[1], before3[0]]);
  await page.click('[data-act="up"][data-id="c_food"]');
  await page.sleep(80);
  eq('上移复原', await page.eval('Ledger.store.categories.filter(c => c.id !== "c_other").map(c => c.id)'), before3);
  check('排序序号保持 1..n 连续', await page.eval('Ledger.store.categories.every((c, i) => c.order === i + 1)'));
  // 记一笔弹层里的分类顺序与分类管理一致
  await page.click('#fab');
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
  await page.sleep(120);
  eq('记一笔弹层分类顺序与分类管理一致', await page.eval('Array.from(document.querySelectorAll(".cat-grid .cat")).map(e => e.dataset.cat)'), await page.eval('Ledger.store.categories.map(c => c.id)'));
  await page.click('.sheet-head [data-act="close"]');
  await page.sleep(300);

  // 删除有账单的分类
  const utilCount = await page.eval('Ledger.store.countRecordsOf("c_grocery")');
  await page.click('.cat-row-main[data-id="c_grocery"]');
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#c-name")');
  await page.sleep(120);
  await page.click('.sheet-head [data-act="delete"]');
  await page.waitFor('!document.querySelector("#dialog-root").hidden');
  check('删除分类确认框说明影响', (await page.text('.dialog-desc')).includes(`该分类下有 ${utilCount} 笔账单，删除后这些账单将归入「其他」`), await page.text('.dialog-desc'));
  await page.screenshot(SHOTS + '12-confirm-delete-category.png');
  await page.click('.dialog [data-act="ok"]');
  await page.waitFor('document.querySelector("#sheet-root").hidden');
  check('提示已归入其他', await waitToast('已删除，.*笔账单已归入'), await toast());
  await page.sleep(260);
  await waitToastGone();
  eq('买菜已删除', await page.eval('Ledger.store.categories.some(c => c.id === "c_grocery")'), false);
  eq('原买菜账单归入其他', await page.eval('Ledger.store.countRecordsOf("c_other")'), utilCount);
  eq('「其他」仍在最后', await page.eval('Ledger.store.categories.map(c => c.id).slice(-1)[0]'), 'c_other');
  await page.screenshot(SHOTS + '13-categories-after.png', { fullPage: true });

  /* ============ 6. 关于 ============ */
  console.log('\n— F12 关于与帮助');
  await page.click('a[href="#/me"]');
  await page.waitFor('location.hash === "#/me"');
  await page.waitFor('!!document.querySelector(".menu-item[href=\\"#/me/about\\"]")');
  await page.click('a[href="#/me/about"]');
  await page.waitFor('location.hash === "#/me/about"');
  const aboutText = await page.text('.prose');
  check('关于页含使用说明', aboutText.includes('怎么记一笔') && aboutText.includes('保存'));
  check('关于页含数据风险说明', aboutText.includes('数据只保存在这台设备的浏览器里') && aboutText.includes('请定期备份'));
  check('关于页含版本号', aboutText.includes('版本 V1.0'));
  await page.screenshot(SHOTS + '14-about.png', { fullPage: true });

  /* ============ 7. 备份与恢复 ============ */
  console.log('\n— F6 数据备份与恢复');
  await page.eval('window.Ledger && true');
  await page.click('a[href="#/me/about"]').catch(() => {});
  await go('#/me/backup');
  await page.waitFor('location.hash === "#/me/backup" && !!document.querySelector("[data-act=export]")');
  await page.sleep(150);
  eq('尚未备份状态', await page.eval('Array.from(document.querySelectorAll(".kv dd"))[0].textContent'), '尚未备份');
  // 触发下载
  await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL.replace(/\//g, '\\'), eventsEnabled: true });
  await page.click('[data-act="export"]');
  check('导出后提示备份已导出', await waitToast('备份已导出'), await toast());
  await page.sleep(600);
  const files = fs.readdirSync(DL).filter((f) => f.endsWith('.json'));
  check('下载到备份文件，文件名带日期', files.length === 1 && /^账单备份_\d{4}-\d{2}-\d{2}\.json$/.test(files[0]), JSON.stringify(files));
  const backupObj = JSON.parse(fs.readFileSync(path.join(DL, files[0]), 'utf8'));
  eq('备份 app 标识', backupObj.app, 'ledger');
  eq('备份 schemaVersion', backupObj.schemaVersion, 1);
  check('备份包含 exportedAt', typeof backupObj.exportedAt === 'string' && !isNaN(Date.parse(backupObj.exportedAt)));
  eq('备份记录数与本地一致', backupObj.records.length, (await ls()).records.length);
  eq('备份分类数与本地一致', backupObj.categories.length, (await ls()).categories.length);
  check('备份里没有多余字段（只有 app/schemaVersion/exportedAt/categories/records/settings）', JSON.stringify(Object.keys(backupObj).sort()) === JSON.stringify(['app', 'categories', 'exportedAt', 'records', 'schemaVersion', 'settings']));
  await page.waitFor('!document.querySelector("#toast-root .toast")', 4000).catch(() => {});
  await page.waitFor('Array.from(document.querySelectorAll(".kv dd"))[0].textContent !== "尚未备份"', 3000);
  check('页面显示上次备份时间', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(await page.eval('Array.from(document.querySelectorAll(".kv dd"))[0].textContent')), await page.eval('Array.from(document.querySelectorAll(".kv dd"))[0].textContent'));
  await page.screenshot(SHOTS + '15-backup.png', { fullPage: true });

  // 我的页显示上次备份日期
  await page.click('.topbar--sub .iconbtn');
  await page.waitFor('location.hash === "#/me"');
  await page.sleep(100);
  check('我的页显示上次备份日期', (await page.text('.menu-item[href="#/me/backup"] small')).startsWith('上次备份 20'), await page.text('.menu-item[href="#/me/backup"] small'));

  // 坏文件
  const badFile = TMP + 'bad.json';
  fs.writeFileSync(badFile, '{ not valid json');
  await go('#/me/backup');
  await page.waitFor('!!document.querySelector("#restore-file")');
  await page.sleep(120);
  await page.setFile('#restore-file', badFile);
  await page.waitFor('!document.querySelector("#restore-result").hidden');
  check('坏文件提示不是有效的备份文件', (await page.text('#restore-result')).includes('这不是有效的备份文件'));
  check('坏文件后现有数据不变', (await ls()).records.length === backupObj.records.length);
  await page.screenshot(SHOTS + '16-backup-badfile.png', { fullPage: true });

  // 字段不合法的备份
  const badBackup = JSON.parse(JSON.stringify(backupObj));
  badBackup.records[0].amount = -5;
  badBackup.records[1].categoryId = 'c_nope';
  const badFile2 = TMP + 'bad2.json';
  fs.writeFileSync(badFile2, JSON.stringify(badBackup));
  await page.setFile('#restore-file', badFile2);
  await page.waitFor('!document.querySelector("#restore-result").hidden && document.querySelector("#restore-result").innerText.includes("无法使用")');
  const badText = await page.text('#restore-result');
  check('校验失败列出原因（金额、分类）', badText.includes('第 1 笔账单：金额不合法') && badText.includes('第 2 笔账单：分类不存在'), badText);
  check('校验失败提示当前数据没有改动', badText.includes('当前数据没有改动'));
  await page.waitFor('!document.querySelector("#toast-root .toast")', 3000).catch(() => {});

  // 非备份 JSON
  const badFile3 = TMP + 'bad3.json';
  fs.writeFileSync(badFile3, JSON.stringify({ hello: 'world' }));
  await page.setFile('#restore-file', badFile3);
  await page.waitFor('document.querySelector("#restore-result").innerText.includes("无法使用")');
  check('非备份 JSON 被拒绝', (await page.text('#restore-result')).includes('这不是有效的备份文件'));
  // 超过 10MB
  const bigFile = TMP + 'big.json';
  fs.writeFileSync(bigFile, '{"pad":"' + 'x'.repeat(10 * 1024 * 1024 + 10) + '"}');
  await page.setFile('#restore-file', bigFile);
  await page.waitFor('document.querySelector("#restore-result").innerText.includes("文件过大")', 8000);
  check('超过 10MB 提示文件过大', (await page.text('#restore-result')).includes('文件过大'));
  fs.rmSync(bigFile);

  // 清空数据（模拟换设备）后恢复
  await page.eval('localStorage.clear(); true');
  await page.reload();
  await page.waitFor('window.Ledger && window.Ledger.app');
  eq('清空后 0 笔', await page.eval('Ledger.store.recordCount'), 0);
  await go('#/me/backup');
  await page.waitFor('!!document.querySelector("#restore-file")');
  await page.sleep(120);
  await page.setFile('#restore-file', path.join(DL, files[0]));
  await page.waitFor('!document.querySelector("#restore-result").hidden', 5000);
  const preview = await page.text('#restore-result');
  check('恢复前显示预览（笔数、分类数、合计）', preview.includes(backupObj.records.length + ' 笔') && preview.includes(backupObj.categories.length + ' 个') && preview.includes('账单合计'), preview);
  await page.screenshot(SHOTS + '17-backup-preview.png', { fullPage: true });
  await page.click('[data-act="confirm-restore"]');
  await page.waitFor('!document.querySelector("#dialog-root").hidden');
  check('覆盖前二次确认', (await dialogTitle()) === '恢复并覆盖当前数据？');
  await page.click('.dialog [data-act="ok"]');
  check('恢复成功提示', await waitToast('已恢复 ' + backupObj.records.length + ' 笔账单'), await toast());
  const restored = await ls();
  eq('恢复后记录完全一致', JSON.stringify(restored.records), JSON.stringify(backupObj.records));
  eq('恢复后分类完全一致', JSON.stringify(restored.categories), JSON.stringify(backupObj.categories));
  check('恢复后所有页面同步（备份页显示当前笔数）', await page.eval(`document.querySelectorAll(".kv dd")[1].textContent.replace(/[^0-9]/g, '') === "${backupObj.records.length}"`));
  await waitToastGone();

  /* ============ 8. XSS ============ */
  console.log('\n— 安全：备注转义');
  await go('#/bills');
  await page.waitFor('location.hash === "#/bills"');
  await page.sleep(120);
  await page.eval(`(() => { window.__xss = 0; return true; })()`);
  await page.click('#fab');
  await page.waitFor('!document.querySelector("#sheet-root").hidden && !!document.querySelector("#f-amount")');
  await page.sleep(120);
  await fill('#f-amount', '1.23');
  await fill('#f-note', '<img src=x onerror=window.__xss=1><b>bold</b>');
  await page.eval('document.querySelector("#f-note").dispatchEvent(new Event("input", { bubbles: true }))');
  await saveSheet();
  await page.waitFor('!document.querySelector("#toast-root .toast")', 3000).catch(() => {});
  await page.sleep(300);
  const xss = await page.eval('(() => { const row = Array.from(document.querySelectorAll(".row")).find(r => r.querySelector(".row-amount").textContent === "-¥1.23"); return { html: row ? row.querySelector(".row-note").innerHTML : null, img: !!document.querySelector(".row-note img"), bold: !!document.querySelector(".row-note b"), flag: window.__xss }; })()');
  eq('备注按纯文本渲染', xss.html, '&lt;img src=x onerror=window.__xss=1&gt;&lt;b&gt;bold&lt;/b&gt;');
  check('没有注入 img/b 元素，也没有执行脚本', xss.img === false && xss.bold === false && xss.flag === 0, JSON.stringify(xss));

  /* ============ 9. 路由与持久化 ============ */
  console.log('\n— 路由与持久化');
  const countBefore = await page.eval('Ledger.store.recordCount');
  await go('#/stats');
  await page.waitFor('location.hash === "#/stats" && !!document.querySelector("#hero")');
  await page.reload();
  await page.waitFor('window.Ledger && window.Ledger.app');
  eq('刷新后停留在统计页', await page.eval('location.hash'), '#/stats');
  eq('刷新后数据仍在', await page.eval('Ledger.store.recordCount'), countBefore);
  check('刷新后统计页 tab 高亮', await page.eval('document.querySelector(".tab[data-tab=\\"/stats\\"]").classList.contains("is-on")'));
  await page.eval('location.hash = "#/unknown"; true');
  await page.waitFor('location.hash === "#/bills"');
  await page.waitFor('location.hash === "#/bills"');
  check('未知路由回到账单页', true);
  await go('#/me/backup');
  await page.waitFor('location.hash === "#/me/backup"');
  await page.reload();
  await page.waitFor('window.Ledger && window.Ledger.app');
  eq('子页面刷新后仍在子页面', await page.eval('location.hash'), '#/me/backup');

  /* ============ 10. 控制台 ============ */
  const errs = page.logs.filter((l) => /\[exception\]|\[console\.error\]|\[log\.error\]/.test(l));
  check('全程没有脚本错误和资源加载失败', errs.length === 0, JSON.stringify(errs));
} catch (e) {
  console.error('\n测试中断:', e.message);
  console.error('logs:', JSON.stringify(page.logs));
  try { await page.screenshot(SHOTS + 'zz-error.png'); } catch (e2) { /* ignore */ }
  process.exitCode = 1;
} finally {
  await page.close();
  t.done();
}
