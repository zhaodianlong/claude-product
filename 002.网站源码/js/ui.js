/* 个人消费记账 · 通用界面部件：图标、提示、确认弹窗、底部弹层、月份切换 */
(function (L) {
  'use strict';
  const U = L.util;

  /* 圆头线性图标，2px 线宽（PRD 3.5.7） */
  const svg = (body) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  const icons = {
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    chevronLeft: svg('<path d="M15 6l-6 6 6 6"/>'),
    chevronRight: svg('<path d="M9 6l6 6-6 6"/>'),
    close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
    trash: svg('<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6"/>'),
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    receipt: svg('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6"/>'),
    chart: svg('<path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>'),
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-6 8-6s6.5 2 8 6"/>'),
    tag: svg('<path d="M3 12V5a2 2 0 0 1 2-2h7l9 9-9 9-9-9z"/><circle cx="8" cy="8" r="1.5"/>'),
    archive: svg('<path d="M3 4h18v4H3zM5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
    alert: svg('<path d="M12 4l9 16H3L12 4zM12 10v4M12 17v.5"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    up: svg('<path d="M6 15l6-6 6 6"/>'),
    down: svg('<path d="M6 9l6 6 6-6"/>'),
    edit: svg('<path d="M4 20l1-4L16 5l3 3L8 19l-4 1z"/>'),
    download: svg('<path d="M12 4v10M8 10l4 4 4-4M5 19h14"/>'),
    upload: svg('<path d="M12 14V4M8 8l4-4 4 4M5 19h14"/>'),
  };

  const $ = (id) => document.getElementById(id);
  const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  /** 把 Tab 键限制在容器内 */
  function trapTab(e, container) {
    const items = Array.from(container.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------- 提示（顶部居中，2 秒，同一时间只显示一条） ---------- */
  let toastTimer = null;
  function toast(message) {
    const root = $('toast-root');
    root.innerHTML = '';
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('is-on'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-on');
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }, 2000);
  }

  /* ---------- 确认弹窗 ---------- */
  let closeDialog = null;
  function confirm(opts) {
    return new Promise((resolve) => {
      if (closeDialog) closeDialog(false);  // 同一时间只开一个
      const root = $('dialog-root');
      const prevFocus = document.activeElement;
      const messageId = opts.message ? ' id="dialog-desc"' : '';
      root.innerHTML =
        '<div class="dialog-backdrop" data-act="cancel"></div>' +
        '<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title"' + (opts.message ? ' aria-describedby="dialog-desc"' : '') + '>' +
          '<h2 class="dialog-title" id="dialog-title">' + U.esc(opts.title) + '</h2>' +
          (opts.message ? '<p class="dialog-desc"' + messageId + '>' + U.esc(opts.message) + '</p>' : '') +
          '<div class="dialog-actions">' +
            '<button type="button" class="btn btn-ghost" data-act="cancel">' + U.esc(opts.cancelText || '取消') + '</button>' +
            '<button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-act="ok">' + U.esc(opts.confirmText || '确定') + '</button>' +
          '</div>' +
        '</div>';
      root.hidden = false;
      const dialog = root.querySelector('.dialog');
      const okBtn = root.querySelector('[data-act="ok"]');

      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); }
        else if (e.key === 'Tab') trapTab(e, dialog);
      };
      const onClick = (e) => {
        const hit = e.target.closest('[data-act]');
        if (hit) close(hit.dataset.act === 'ok');
      };
      function close(result) {
        if (closeDialog !== close) return;
        closeDialog = null;
        document.removeEventListener('keydown', onKey, true);
        root.removeEventListener('click', onClick);
        root.hidden = true;
        root.innerHTML = '';
        if (prevFocus && document.contains(prevFocus) && prevFocus.focus) prevFocus.focus();
        resolve(result);
      }
      closeDialog = close;
      document.addEventListener('keydown', onKey, true);
      root.addEventListener('click', onClick);
      okBtn.focus();
    });
  }
  const isDialogOpen = () => !!closeDialog;

  /* ---------- 底部弹层 ---------- */
  let sheetState = null;
  let hideTimer = null;

  function openSheet(html, opts) {
    const root = $('sheet-root');
    clearTimeout(hideTimer);
    if (sheetState) {  // 不允许叠开：先收起旧的
      document.removeEventListener('keydown', sheetState.onKey, true);
      sheetState = null;
    }
    const prevFocus = document.activeElement;
    root.innerHTML =
      '<div class="sheet-backdrop" data-sheet-close></div>' +
      '<div class="sheet" role="dialog" aria-modal="true" aria-label="' + U.esc(opts.ariaLabel || '') + '" tabindex="-1">' +
        '<div class="sheet-grabber" aria-hidden="true"></div>' + html +
      '</div>';
    root.hidden = false;
    document.body.classList.add('is-locked');
    const sheet = root.querySelector('.sheet');
    requestAnimationFrame(() => root.classList.add('is-on'));

    const onKey = (e) => {
      if (isDialogOpen()) return;
      if (e.key === 'Escape') { e.preventDefault(); opts.onRequestClose(); }
      else if (e.key === 'Tab') trapTab(e, sheet);
    };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('.sheet-backdrop').addEventListener('click', opts.onRequestClose);
    sheetState = { root, prevFocus, onKey };
    if (opts.onMount) opts.onMount(sheet);
    return sheet;
  }

  function closeSheet() {
    if (!sheetState) return;
    const st = sheetState;
    sheetState = null;
    document.removeEventListener('keydown', st.onKey, true);
    st.root.classList.remove('is-on');
    document.body.classList.remove('is-locked');
    const prevFocus = st.prevFocus;
    hideTimer = setTimeout(() => {
      st.root.hidden = true;
      st.root.innerHTML = '';
    }, 260);
    if (prevFocus && document.contains(prevFocus) && prevFocus.focus) prevFocus.focus();
  }
  const isSheetOpen = () => !!sheetState;

  /* ---------- 月份切换 ---------- */
  function monthNavHtml(month) {
    const cur = U.currentMonth();
    return (
      '<span class="topbar-side"></span>' +
      '<div class="monthnav">' +
        '<button type="button" class="iconbtn" data-act="prev-month" aria-label="上个月"' + (month <= L.data.MIN_MONTH ? ' disabled' : '') + '>' + icons.chevronLeft + '</button>' +
        '<span class="monthnav-label">' + U.fmtMonth(month) + '</span>' +
        '<button type="button" class="iconbtn" data-act="next-month" aria-label="下个月"' + (month >= cur ? ' disabled' : '') + '>' + icons.chevronRight + '</button>' +
      '</div>' +
      '<span class="topbar-side"></span>'
    );
  }

  /** 浏览非当前月时显示的「回到本月」入口 */
  const backToMonthHtml = (month) =>
    (month !== U.currentMonth() ? '<button type="button" class="linkbtn" data-act="this-month">回到本月</button>' : '');

  /** 点击月份切换按钮后返回新的月份；不是月份切换则返回 null */
  function monthFromAct(act, month) {
    const cur = U.currentMonth();
    if (act === 'prev-month' && month > L.data.MIN_MONTH) return U.shiftMonth(month, -1);
    if (act === 'next-month' && month < cur) return U.shiftMonth(month, 1);
    if (act === 'this-month') return cur;
    return null;
  }

  /* ---------- 大号数字：位数过多时自动缩小，最小 28px（PRD 3.5.5） ---------- */
  function fitHero(el) {
    if (!el) return;
    let size = window.innerWidth >= 390 ? 48 : 40;
    el.style.fontSize = size + 'px';
    while (size > 28 && el.scrollWidth > el.clientWidth + 1) {
      size -= 2;
      el.style.fontSize = size + 'px';
    }
  }

  /* ---------- 空状态 ---------- */
  function emptyHtml(o) {
    return (
      '<section class="empty">' +
        (o.art ? '<img class="empty-art" src="' + U.esc(o.art) + '" alt="" decoding="async" onerror="this.remove()">' : '') +
        '<p class="empty-title">' + U.esc(o.title) + '</p>' +
        '<p class="empty-desc">' + U.esc(o.desc) + '</p>' +
        '<button type="button" class="btn btn-primary" data-act="' + U.esc(o.act || 'add') + '">' + U.esc(o.button) + '</button>' +
      '</section>'
    );
  }

  L.ui = { icons, toast, confirm, isDialogOpen, openSheet, closeSheet, isSheetOpen, monthNavHtml, backToMonthHtml, monthFromAct, fitHero, emptyHtml };
})(window.Ledger = window.Ledger || {});
