/* 个人消费记账 · 账单页（首页）：月度概览 + 按日分组的账单列表（PRD F2） */
(function (L) {
  'use strict';
  const U = L.util, S = L.store, ui = L.ui;
  L.views = L.views || {};

  const state = { month: U.currentMonth() };

  function groupByDate(records) {
    const groups = [];
    let cur = null;
    for (const r of records) {
      if (!cur || cur.date !== r.date) { cur = { date: r.date, total: 0, items: [] }; groups.push(cur); }
      cur.items.push(r);
      cur.total += r.amount;
    }
    return groups;
  }

  function rowHtml(r) {
    const cat = S.categoryById(r.categoryId) || { name: '其他', icon: '📦', tint: L.data.OTHER_TINT };
    return '<button type="button" class="row" data-id="' + U.esc(r.id) + '">' +
      '<span class="chip" style="background:' + cat.tint + '" aria-hidden="true">' + U.esc(cat.icon) + '</span>' +
      '<span class="row-main">' +
        '<span class="row-title">' + U.esc(cat.name) + '</span>' +
        (r.note ? '<span class="row-note">' + U.esc(r.note) + '</span>' : '') +
      '</span>' +
      '<span class="row-amount">-' + U.fmtYen(r.amount) + '</span>' +
    '</button>';
  }

  function groupHtml(g) {
    return '<div class="dayhead"><span>' + U.esc(U.fmtDayLabel(g.date)) + '</span>' +
      '<span class="dayhead-total">' + U.fmtYen(g.total) + '</span></div>' +
      '<section class="card list">' + g.items.map(rowHtml).join('') + '</section>';
  }

  function render(container) {
    const month = state.month;
    const cur = U.currentMonth();
    const isCurrent = month === cur;
    const sum = S.summary(month);
    const groups = groupByDate(S.recordsOfMonth(month));
    // 概览标题：当前月叫「本月」，其他月份显示月份
    const monthName = month.slice(0, 4) !== cur.slice(0, 4) ? U.fmtMonth(month) : (+month.slice(5, 7)) + '月';

    container.innerHTML =
      '<header class="topbar">' + ui.monthNavHtml(month) + '</header>' +
      '<section class="overview" aria-label="月度概览">' +
        '<div class="overview-top"><div class="overview-label">' + (isCurrent ? '本月支出' : monthName + '支出') + '</div>' + ui.backToMonthHtml(month) + '</div>' +
        '<div class="hero" id="hero">' + U.fmtYen(sum.total) + '</div>' +
        '<div class="overview-sub">共 ' + sum.count + ' 笔' + (isCurrent ? ' · 今日 ' + U.fmtYen(sum.todayTotal) : '') + '</div>' +
      '</section>' +
      (groups.length
        ? groups.map(groupHtml).join('')
        : ui.emptyHtml({
            art: L.data.ART.emptyBills,
            title: (isCurrent ? '本月' : monthName) + '还没有账单',
            desc: '记下第一笔，看看这个月的钱花在哪。',
            button: '记一笔', act: 'add',
          }));
    ui.fitHero(container.querySelector('#hero'));
  }

  function onClick(e) {
    const act = e.target.closest('[data-act]');
    if (act) {
      const name = act.dataset.act;
      const m = ui.monthFromAct(name, state.month);
      if (m) { state.month = m; L.app.rerender(true); return; }
      if (name === 'add') { L.sheet.open({ mode: 'add' }); return; }
    }
    const row = e.target.closest('.row[data-id]');
    if (row) L.sheet.open({ mode: 'edit', id: row.dataset.id });
  }

  L.views.bills = { render, onClick, month: () => state.month };
})(window.Ledger = window.Ledger || {});
