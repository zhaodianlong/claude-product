/* 个人消费记账 · 入口：路由、底部导航、悬浮按钮、全局提示条 */
(function (L) {
  'use strict';
  const U = L.util, S = L.store, ui = L.ui;

  const main = document.getElementById('main');
  const banners = document.getElementById('banners');
  const tabs = Array.from(document.querySelectorAll('.tab[data-tab]'));

  const routes = {
    '/bills': L.views.bills,
    '/stats': L.views.stats,
    '/me': L.views.me,
    '/me/categories': L.views.categories,
    '/me/backup': L.views.backup,
    '/me/about': L.views.about,
  };

  const scrollMemory = {};
  let currentPath = null;

  function pathFromHash() {
    const h = location.hash.replace(/^#/, '');
    return Object.prototype.hasOwnProperty.call(routes, h) ? h : '/bills';
  }

  function updateTabs(path) {
    const root = '/' + path.split('/')[1];
    tabs.forEach((tab) => {
      const on = tab.dataset.tab === root;
      tab.classList.toggle('is-on', on);
      if (on) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
  }

  /* 全局提示条：存储不可用、数据损坏、file:// 打开 */
  function renderBanners() {
    const parts = [];
    if (!S.state.available) {
      parts.push('<div class="banner banner--danger" role="alert">' + ui.icons.alert + '<p>当前浏览器无法保存数据，请关闭无痕模式或更换浏览器。</p></div>');
    }
    if (S.state.corrupt) {
      parts.push('<div class="banner banner--danger" role="alert">' + ui.icons.alert +
        '<p>本地数据无法读取，原始数据已另存。请到 <a href="#/me/backup">数据备份与恢复</a> 从备份恢复。</p></div>');
    }
    if (location.protocol === 'file:' && (currentPath === '/bills' || currentPath === '/me/backup')) {
      parts.push('<div class="banner banner--info">' + ui.icons.info + '<p>当前是直接打开的本地文件，浏览器可能无法稳定保存数据。请通过网址访问。</p></div>');
    }
    banners.innerHTML = parts.join('');
  }

  function draw() {
    const view = routes[currentPath];
    main.innerHTML = '';
    view.render(main);
    renderBanners();
  }

  function render() {
    const raw = location.hash.replace(/^#/, '');
    const path = pathFromHash();
    // 未知路由（或没有 hash）统一回到账单页
    if (raw !== path) history.replaceState(null, '', '#' + path);
    if (currentPath && currentPath !== path) scrollMemory[currentPath] = window.scrollY;
    currentPath = path;
    updateTabs(path);
    draw();
    window.scrollTo(0, scrollMemory[path] || 0);
  }

  /** 数据变更后重绘当前页，保持滚动位置 */
  function refresh() {
    if (!currentPath) return;
    const y = window.scrollY;
    draw();
    window.scrollTo(0, y);
  }

  /** 视图内部状态变化后的重绘；scrollTop 为 true 时回到页面顶部 */
  function rerender(scrollTop) {
    if (!currentPath) return;
    draw();
    if (scrollTop) window.scrollTo(0, 0);
  }

  function navigate(path) {
    if (location.hash === '#' + path) render();
    else location.hash = path;
  }

  /** 当前查看的月份：账单页或统计页各自记住的月份 */
  function viewedMonth() {
    const view = routes[currentPath];
    return view && view.month ? view.month() : L.views.bills.month();
  }

  function flashRow(id) {
    const row = main.querySelector('.row[data-id="' + id + '"]');
    if (!row) return;
    row.classList.add('is-new');
    setTimeout(() => row.classList.remove('is-new'), 1600);
  }

  /** 账单保存成功后的提示（PRD F1、F3） */
  function afterRecordSaved(o) {
    const viewed = viewedMonth();
    const month = o.record.date.slice(0, 7);
    if (o.mode === 'add') {
      if (month === viewed) {
        ui.toast('已记一笔 ' + U.fmtYen(o.record.amount));
        flashRow(o.record.id);
      } else {
        ui.toast('已记一笔 ' + U.fmtYen(o.record.amount) + '（' + U.fmtMonth(month) + '）');
      }
    } else {
      ui.toast(month === viewed ? '已保存' : '已保存，该账单已移至 ' + U.fmtMonth(month));
    }
  }

  /* ---------- 启动 ---------- */
  S.init();

  document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = ui.icons[el.dataset.icon] || ''; });

  main.addEventListener('click', (e) => { const v = routes[currentPath]; if (v && v.onClick) v.onClick(e); });
  main.addEventListener('change', (e) => { const v = routes[currentPath]; if (v && v.onChange) v.onChange(e); });
  document.getElementById('fab').addEventListener('click', () => L.sheet.open({ mode: 'add' }));
  window.addEventListener('hashchange', render);
  window.addEventListener('resize', U.debounce(() => ui.fitHero(document.getElementById('hero')), 150));
  S.subscribe(refresh);

  if (!location.hash || !Object.prototype.hasOwnProperty.call(routes, location.hash.replace(/^#/, ''))) {
    history.replaceState(null, '', '#/bills');
  }
  render();

  L.app = { render, refresh, rerender, navigate, viewedMonth, afterRecordSaved };
})(window.Ledger = window.Ledger || {});
