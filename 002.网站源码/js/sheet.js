/* 个人消费记账 · 记一笔弹层：新增与编辑共用（PRD F1、F3） */
(function (L) {
  'use strict';
  const U = L.util, S = L.store, ui = L.ui;

  /** 3200 → '32'，3250 → '32.5'，3205 → '32.05' */
  function centsToInput(cents) {
    const s = Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0');
    return s.replace(/0+$/, '').replace(/\.$/, '');
  }

  function open(opts) {
    const mode = opts && opts.mode === 'edit' ? 'edit' : 'add';
    const existing = mode === 'edit' ? S.records.find((r) => r.id === opts.id) : null;
    if (mode === 'edit' && !existing) { ui.toast('这笔账单已不存在'); return; }

    const lastCategory = S.categoryById(S.settings.lastCategoryId);
    const st = {
      mode,
      id: existing ? existing.id : null,
      categoryId: existing ? existing.categoryId : (lastCategory ? lastCategory.id : L.data.OTHER_ID),
      date: existing ? existing.date : U.today(),
      original: existing ? { amount: existing.amount, categoryId: existing.categoryId, date: existing.date, note: existing.note } : null,
      saving: false,
      closed: false,
    };

    const catHtml = S.categories.map((c) => {
      const tint = L.data.tintOf(c.color);
      return '<button type="button" class="cat" role="radio" aria-checked="' + (c.id === st.categoryId) + '" data-cat="' + U.esc(c.id) + '">' +
        '<span class="chip" style="background:' + tint + '" aria-hidden="true">' + U.esc(c.icon) + '</span>' +
        '<span class="cat-name">' + U.esc(c.name) + '</span></button>';
    }).join('');

    const html =
      '<header class="sheet-head">' +
        '<button type="button" class="iconbtn" data-act="close" aria-label="关闭">' + ui.icons.close + '</button>' +
        '<h2 class="sheet-title">' + (mode === 'add' ? '记一笔' : '编辑账单') + '</h2>' +
        (mode === 'edit'
          ? '<button type="button" class="iconbtn iconbtn--danger" data-act="delete" aria-label="删除这笔账单">' + ui.icons.trash + '</button>'
          : '<span></span>') +
      '</header>' +
      '<div class="sheet-body">' +
        '<label class="field-label" for="f-amount">金额</label>' +
        '<div class="amount-box">' +
          '<span class="amount-yen" aria-hidden="true">¥</span>' +
          '<input id="f-amount" class="amount-input" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" enterkeyhint="done"' +
            ' value="' + U.esc(existing ? centsToInput(existing.amount) : '') + '" aria-describedby="f-amount-err">' +
        '</div>' +
        '<p class="field-err" id="f-amount-err" role="alert"></p>' +
        '<div class="field-label" id="f-cat-label">分类</div>' +
        '<div class="cat-grid" role="radiogroup" aria-labelledby="f-cat-label">' + catHtml + '</div>' +
        '<button type="button" class="field-row" data-act="toggle-date" aria-expanded="false" aria-controls="f-date-panel">' +
          '<span class="field-row-label">日期</span>' +
          '<span class="field-row-value" id="f-date-label"></span>' +
          '<span class="field-row-arrow">' + ui.icons.chevronRight + '</span>' +
        '</button>' +
        '<div class="date-panel" id="f-date-panel" hidden>' +
          '<div class="date-quick">' +
            '<button type="button" class="pill" data-date="0">今天</button>' +
            '<button type="button" class="pill" data-date="-1">昨天</button>' +
            '<button type="button" class="pill" data-date="-2">前天</button>' +
          '</div>' +
          '<label class="date-other" for="f-date"><span>其他日期</span>' +
            '<input id="f-date" type="date" min="' + L.data.MIN_DATE + '" max="' + U.today() + '">' +
          '</label>' +
        '</div>' +
        '<label class="field-row" for="f-note">' +
          '<span class="field-row-label">备注</span>' +
          '<input id="f-note" class="note-input" type="text" placeholder="选填，例如：午餐 牛肉面" enterkeyhint="done" value="' + U.esc(existing ? existing.note : '') + '">' +
          '<span class="note-count" id="f-note-count" aria-hidden="true"></span>' +
        '</label>' +
      '</div>' +
      '<footer class="sheet-foot">' +
        '<button type="button" class="btn btn-primary btn-block" data-act="save" id="f-save">保存</button>' +
      '</footer>';

    let amount = null, note = null;

    function isDirty() {
      if (!amount) return false;
      if (st.mode === 'add') return amount.value !== '' || note.value.trim() !== '';
      return U.parseYuan(amount.value) !== st.original.amount ||
        st.categoryId !== st.original.categoryId ||
        st.date !== st.original.date ||
        note.value.trim() !== st.original.note;
    }

    function requestClose() {
      if (st.saving || st.closed) return;
      if (!isDirty()) { st.closed = true; ui.closeSheet(); return; }
      ui.confirm({
        title: st.mode === 'add' ? '放弃这笔记录？' : '放弃修改？',
        message: st.mode === 'add' ? '关闭后这笔记录不会保存。' : '关闭后本次修改不会保存。',
        confirmText: '放弃', cancelText: '继续编辑', danger: true,
      }).then((ok) => {
        if (!ok || st.closed) return;
        st.closed = true;
        ui.closeSheet();
      });
    }

    ui.openSheet(html, {
      ariaLabel: mode === 'add' ? '记一笔' : '编辑账单',
      onRequestClose: requestClose,
      onMount(sheet) {
        const err = sheet.querySelector('#f-amount-err');
        const saveBtn = sheet.querySelector('#f-save');
        const dateLabel = sheet.querySelector('#f-date-label');
        const datePanel = sheet.querySelector('#f-date-panel');
        const dateToggle = sheet.querySelector('[data-act="toggle-date"]');
        const dateInput = sheet.querySelector('#f-date');
        const noteCount = sheet.querySelector('#f-note-count');
        amount = sheet.querySelector('#f-amount');
        note = sheet.querySelector('#f-note');

        function renderDate() {
          dateLabel.textContent = U.fmtDayLabel(st.date);
          dateInput.value = st.date;
          sheet.querySelectorAll('[data-date]').forEach((b) => {
            b.classList.toggle('is-on', U.shiftDate(U.today(), +b.dataset.date) === st.date);
          });
        }

        /** 返回金额（分）；不合法时按钮置灰并显示提示 */
        function validateAmount() {
          const text = amount.value;
          const cents = U.parseYuan(text);
          const bad = text !== '' && cents == null;
          let msg = '';
          if (bad) msg = /^-/.test(text) || /^0+(\.0*)?$/.test(text) ? '金额要大于 0' : '请输入正确的金额，最多 2 位小数';
          err.textContent = msg;
          amount.setAttribute('aria-invalid', bad ? 'true' : 'false');
          saveBtn.disabled = cents == null || st.saving;
          return cents;
        }

        function limitNote() {
          const chars = Array.from(note.value);
          if (chars.length > 100) note.value = chars.slice(0, 100).join('');
          const n = Math.min(chars.length, 100);
          noteCount.textContent = n >= 80 ? (100 - n) + ' 字' : '';
        }

        function save() {
          if (st.saving) return;
          const cents = validateAmount();
          if (cents == null) {
            if (amount.value === '') err.textContent = '请输入金额';
            amount.focus();
            return;
          }
          st.saving = true;
          saveBtn.disabled = true;
          const input = { amount: cents, categoryId: st.categoryId, date: st.date, note: note.value };
          const res = st.mode === 'add' ? S.addRecord(input) : S.updateRecord(st.id, input);
          st.saving = false;
          if (!res.ok) {
            validateAmount();
            if (res.error === 'save') ui.toast(res.saveError === 'quota' ? '保存失败，存储空间已满，请先导出备份' : '保存失败，请重试');
            else { err.textContent = res.error; ui.toast(res.error); }
            return;
          }
          st.closed = true;
          ui.closeSheet();
          L.app.afterRecordSaved({ mode: st.mode, record: res.record });
        }

        function remove() {
          if (st.saving) return;
          ui.confirm({
            title: '删除这笔 ' + U.fmtYen(existing.amount) + ' 的账单？',
            message: '删除后无法恢复。',
            confirmText: '删除', cancelText: '取消', danger: true,
          }).then((ok) => {
            if (!ok || st.closed) return;
            const res = S.deleteRecord(st.id);
            if (!res.ok) { ui.toast(res.error === 'save' ? '删除失败，请重试' : res.error); return; }
            st.closed = true;
            ui.closeSheet();
            ui.toast('已删除');
          });
        }

        amount.addEventListener('input', () => {
          const clean = U.sanitizeAmount(amount.value);
          if (clean !== amount.value) amount.value = clean;
          validateAmount();
        });
        note.addEventListener('input', limitNote);
        dateInput.addEventListener('change', () => {
          const v = dateInput.value;
          if (U.isValidDate(v) && v >= L.data.MIN_DATE && v <= U.today()) st.date = v;
          renderDate();  // 不合法就恢复原值
        });
        sheet.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && (e.target === amount || e.target === note)) { e.preventDefault(); save(); }
        });
        sheet.addEventListener('click', (e) => {
          const cat = e.target.closest('[data-cat]');
          if (cat) {
            st.categoryId = cat.dataset.cat;
            sheet.querySelectorAll('[data-cat]').forEach((b) => b.setAttribute('aria-checked', String(b === cat)));
            return;
          }
          const quick = e.target.closest('[data-date]');
          if (quick) {
            st.date = U.shiftDate(U.today(), +quick.dataset.date);
            renderDate();
            datePanel.hidden = true;
            dateToggle.setAttribute('aria-expanded', 'false');
            return;
          }
          const act = e.target.closest('[data-act]');
          if (!act) return;
          const name = act.dataset.act;
          if (name === 'save') save();
          else if (name === 'delete') remove();
          else if (name === 'close') requestClose();
          else if (name === 'toggle-date') {
            datePanel.hidden = !datePanel.hidden;
            dateToggle.setAttribute('aria-expanded', String(!datePanel.hidden));
          }
        });

        renderDate();
        limitNote();
        validateAmount();
        if (st.mode === 'add') amount.focus();  // 同步聚焦，唤起数字键盘
        else sheet.focus();
      },
    });
  }

  L.sheet = { open, centsToInput };
})(window.Ledger = window.Ledger || {});
