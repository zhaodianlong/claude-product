/* 个人消费记账 · 统计页：月度汇总 + 分类占比（PRD F5 的 P0 部分） */
(function (L) {
  'use strict';
  const U = L.util, S = L.store, ui = L.ui;
  L.views = L.views || {};

  const state = { month: U.currentMonth() };

  function pctText(p) {
    return p > 0 && p < 0.1 ? '&lt;0.1%' : p.toFixed(1) + '%';
  }

  function meterHtml(row) {
    const c = row.category;
    return '<div class="meter">' +
      '<div class="meter-head">' +
        '<span class="chip chip--sm" style="background:' + c.tint + '" aria-hidden="true">' + U.esc(c.icon) + '</span>' +
        '<span class="meter-name">' + U.esc(c.name) + '</span>' +
        '<span class="meter-val"><b>' + U.fmtYen(row.total) + '</b>' + pctText(row.pct) + '</span>' +
      '</div>' +
      '<div class="track" role="img" aria-label="占本月支出 ' + row.pct.toFixed(1) + '%"><i style="width:' + row.pct.toFixed(2) + '%"></i></div>' +
    '</div>';
  }

  function render(container) {
    const month = state.month;
    const sum = S.summary(month);
    const rows = S.categoryTotals(month);
    const isCurrent = month === U.currentMonth();
    const monthName = month.slice(0, 4) !== U.currentMonth().slice(0, 4) ? U.fmtMonth(month) : (+month.slice(5, 7)) + '月';

    let body;
    if (!sum.count) {
      // 空月份也保留大号数字和「回到本月」入口，和账单页保持一致
      body =
        '<section class="stats-head">' +
          '<div class="overview-top"><div class="stats-label">支出</div>' + ui.backToMonthHtml(month) + '</div>' +
          '<div class="hero" id="hero">' + U.fmtYen(0) + '</div>' +
        '</section>' +
        ui.emptyHtml({
          art: L.data.ART.emptyBills,
          title: (isCurrent ? '本月' : monthName) + '还没有账单',
          desc: '记一笔之后，这里会显示支出汇总和分类占比。',
          button: '记一笔', act: 'add',
        });
    } else {
      body =
        '<section class="stats-head">' +
          '<div class="overview-top"><div class="stats-label">支出</div>' + ui.backToMonthHtml(month) + '</div>' +
          '<div class="hero" id="hero">' + U.fmtYen(sum.total) + '</div>' +
          '<div class="statrow">' +
            '<div class="stat"><span class="stat-label">笔数</span><span class="stat-value">' + sum.count + ' 笔</span></div>' +
            '<div class="stat"><span class="stat-label">日均</span><span class="stat-value">' + U.fmtYen(sum.avg) + '</span></div>' +
            '<div class="stat"><span class="stat-label">最高单日</span><span class="stat-value">' + U.fmtYen(sum.maxDay.total) +
              '<span class="stat-sub">' + U.fmtShortDay(sum.maxDay.date) + '</span></span></div>' +
          '</div>' +
        '</section>' +
        '<h2 class="section-title">分类占比</h2>' +
        '<section class="card meters">' + rows.map(meterHtml).join('') + '</section>';
    }

    container.innerHTML = '<header class="topbar">' + ui.monthNavHtml(month) + '</header>' + body;
    ui.fitHero(container.querySelector('#hero'));
  }

  function onClick(e) {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const m = ui.monthFromAct(act.dataset.act, state.month);
    if (m) { state.month = m; L.app.rerender(true); return; }
    if (act.dataset.act === 'add') L.sheet.open({ mode: 'add' });
  }

  L.views.stats = { render, onClick, month: () => state.month };
})(window.Ledger = window.Ledger || {});
