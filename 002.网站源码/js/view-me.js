/* 个人消费记账 · 我的页及其子页：分类管理、数据备份与恢复、关于与帮助（PRD F4、F6、F12） */
(function (L) {
  'use strict';
  const U = L.util, S = L.store, ui = L.ui, D = L.data;
  L.views = L.views || {};

  const pad = (n) => (n < 10 ? '0' : '') + n;
  function fmtDateTime(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '未知';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  const fmtDate = (iso) => fmtDateTime(iso).slice(0, 10);
  const isWeChat = () => /MicroMessenger/i.test(navigator.userAgent);
  const backBar = (title) =>
    '<header class="topbar topbar--sub">' +
      '<a class="iconbtn" href="#/me" aria-label="返回">' + ui.icons.chevronLeft + '</a>' +
      '<h1 class="page-title">' + title + '</h1>' +
      '<span class="topbar-side topbar-side--end"></span>' +
    '</header>';

  /* ================= 我的 ================= */
  function renderMe(container) {
    const remind = S.backupReminder();
    const at = S.settings.lastBackupAt;
    container.innerHTML =
      '<header class="topbar topbar--sub">' +
        '<span class="topbar-side"></span><h1 class="page-title">我的</h1><span class="topbar-side topbar-side--end"></span>' +
      '</header>' +
      (remind
        ? '<div class="banner banner--warn">' + ui.icons.clock +
          '<p>' + (remind.never ? '还没有备份过' : '已 ' + remind.days + ' 天未备份') + '</p>' +
          '<a href="#/me/backup">去备份</a></div>'
        : '') +
      (S.recordCount >= D.WARN_RECORDS
        ? '<div class="banner banner--warn">' + ui.icons.alert +
          '<p>已有 ' + S.recordCount.toLocaleString('en-US') + ' 笔账单，建议尽快导出备份。</p>' +
          '<a href="#/me/backup">去备份</a></div>'
        : '') +
      '<section class="card menu">' +
        '<a class="menu-item" href="#/me/categories">' +
          '<span class="menu-icon">' + ui.icons.tag + '</span>' +
          '<span class="menu-text"><b>分类管理</b><small>' + S.categories.length + ' 个分类</small></span>' +
          '<span class="menu-arrow">' + ui.icons.chevronRight + '</span></a>' +
        '<a class="menu-item" href="#/me/backup">' +
          '<span class="menu-icon">' + ui.icons.archive + '</span>' +
          '<span class="menu-text"><b>数据备份与恢复</b><small>' + (at ? '上次备份 ' + fmtDate(at) : '尚未备份') + '</small></span>' +
          '<span class="menu-arrow">' + ui.icons.chevronRight + '</span></a>' +
        '<a class="menu-item" href="#/me/about">' +
          '<span class="menu-icon">' + ui.icons.info + '</span>' +
          '<span class="menu-text"><b>关于与帮助</b><small>使用说明与数据安全</small></span>' +
          '<span class="menu-arrow">' + ui.icons.chevronRight + '</span></a>' +
      '</section>';
  }

  /* ================= 分类管理 ================= */
  function renderCategories(container) {
    const cats = S.categories;
    const movable = cats.filter((c) => c.id !== D.OTHER_ID);
    const counts = new Map();
    for (const r of S.records) counts.set(r.categoryId, (counts.get(r.categoryId) || 0) + 1);
    const full = cats.length >= D.MAX_CATEGORIES;

    const rows = cats.map((c) => {
      const isOther = c.id === D.OTHER_ID;
      const idx = movable.indexOf(c);
      const main =
        '<span class="chip" style="background:' + D.tintOf(c.color) + '" aria-hidden="true">' + U.esc(c.icon) + '</span>' +
        '<span class="cat-row-text"><span class="cat-row-name">' + U.esc(c.name) + '</span>' +
        '<span class="cat-row-meta">' + (isOther ? '兜底分类，不可修改' : (counts.get(c.id) || 0) + ' 笔') + '</span></span>';
      if (isOther) return '<div class="cat-row cat-row--fixed">' + main + '</div>';
      return '<div class="cat-row">' +
        '<button type="button" class="cat-row-main" data-act="edit" data-id="' + U.esc(c.id) + '" aria-label="编辑「' + U.esc(c.name) + '」">' + main + '</button>' +
        '<button type="button" class="iconbtn" data-act="up" data-id="' + U.esc(c.id) + '" aria-label="上移「' + U.esc(c.name) + '」"' + (idx === 0 ? ' disabled' : '') + '>' + ui.icons.up + '</button>' +
        '<button type="button" class="iconbtn" data-act="down" data-id="' + U.esc(c.id) + '" aria-label="下移「' + U.esc(c.name) + '」"' + (idx === movable.length - 1 ? ' disabled' : '') + '>' + ui.icons.down + '</button>' +
      '</div>';
    }).join('');

    container.innerHTML =
      backBar('分类管理') +
      '<p class="page-hint">共 ' + cats.length + ' 个分类，最多 ' + D.MAX_CATEGORIES + ' 个。颜色只是装饰，分类靠图标和名称区分。</p>' +
      '<section class="card cat-list">' + rows + '</section>' +
      '<button type="button" class="btn btn-primary btn-block" data-act="add"' + (full ? ' disabled' : '') + '>新增分类</button>' +
      (full ? '<p class="page-hint">已达到 ' + D.MAX_CATEGORIES + ' 个分类的上限。</p>' : '');
  }

  function onCategoriesClick(e) {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act, id = act.dataset.id;
    if (name === 'add') { openCategoryEditor(null); return; }
    if (name === 'edit') { openCategoryEditor(S.categories.find((c) => c.id === id)); return; }
    if (name === 'up' || name === 'down') {
      const res = S.moveCategory(id, name === 'up' ? -1 : 1);
      if (!res.ok) ui.toast(res.error === 'save' ? '保存失败，请重试' : res.error);
    }
  }

  /** 新增 / 编辑分类的弹层 */
  function openCategoryEditor(cat) {
    const isEdit = !!cat;
    const st = {
      id: isEdit ? cat.id : null,
      icon: isEdit ? cat.icon : D.EMOJIS[0],
      color: isEdit ? cat.color : D.PALETTE[0].color,
      closed: false,
    };
    const iconHtml = D.EMOJIS.map((em) =>
      '<button type="button" class="emoji" role="radio" aria-checked="' + (em === st.icon) + '" data-icon-choice="' + U.esc(em) + '" aria-label="图标 ' + U.esc(em) + '">' + U.esc(em) + '</button>').join('');
    const colorHtml = D.PALETTE.map((p) =>
      '<button type="button" class="swatch" role="radio" aria-checked="' + (p.color === st.color) + '" data-color-choice="' + p.color + '">' +
        '<i style="background:' + p.color + '">' + ui.icons.check + '</i><span>' + p.name + '</span></button>').join('');

    const html =
      '<header class="sheet-head">' +
        '<button type="button" class="iconbtn" data-act="close" aria-label="关闭">' + ui.icons.close + '</button>' +
        '<h2 class="sheet-title">' + (isEdit ? '编辑分类' : '新增分类') + '</h2>' +
        (isEdit ? '<button type="button" class="iconbtn iconbtn--danger" data-act="delete" aria-label="删除这个分类">' + ui.icons.trash + '</button>' : '<span></span>') +
      '</header>' +
      '<div class="sheet-body">' +
        '<div class="cat-preview"><span class="chip" id="c-preview-chip" aria-hidden="true"></span><span class="cat-preview-name" id="c-preview-name"></span></div>' +
        '<label class="field-label" for="c-name">名称</label>' +
        '<input id="c-name" class="text-input" type="text" placeholder="1 到 6 个字" autocomplete="off" value="' + U.esc(isEdit ? cat.name : '') + '" aria-describedby="c-name-err">' +
        '<p class="field-err" id="c-name-err" role="alert"></p>' +
        '<div class="field-label" id="c-icon-label">图标</div>' +
        '<div class="emoji-grid" role="radiogroup" aria-labelledby="c-icon-label">' + iconHtml + '</div>' +
        '<div class="field-label" id="c-color-label">颜色</div>' +
        '<div class="color-row" role="radiogroup" aria-labelledby="c-color-label">' + colorHtml + '</div>' +
      '</div>' +
      '<footer class="sheet-foot"><button type="button" class="btn btn-primary btn-block" data-act="save">保存</button></footer>';

    function close() {
      if (st.closed) return;
      st.closed = true;
      ui.closeSheet();
    }

    ui.openSheet(html, {
      ariaLabel: isEdit ? '编辑分类' : '新增分类',
      onRequestClose: close,
      onMount(sheet) {
        const nameEl = sheet.querySelector('#c-name');
        const nameErr = sheet.querySelector('#c-name-err');
        const chip = sheet.querySelector('#c-preview-chip');
        const previewName = sheet.querySelector('#c-preview-name');

        function renderPreview() {
          chip.style.background = D.tintOf(st.color);
          chip.textContent = st.icon;
          previewName.textContent = nameEl.value.trim() || '分类名称';
        }
        function limitName() {
          const chars = Array.from(nameEl.value);
          if (chars.length > 6) nameEl.value = chars.slice(0, 6).join('');
        }

        function save() {
          const input = { name: nameEl.value, icon: st.icon, color: st.color };
          const res = isEdit ? S.updateCategory(st.id, input) : S.addCategory(input);
          if (!res.ok) {
            if (res.error === 'save') { ui.toast('保存失败，请重试'); return; }
            nameErr.textContent = res.error;
            nameEl.setAttribute('aria-invalid', 'true');
            nameEl.focus();
            return;
          }
          close();
          ui.toast(isEdit ? '分类已更新' : '分类已添加');
        }

        function remove() {
          const n = S.countRecordsOf(st.id);
          ui.confirm({
            title: '删除分类「' + cat.name + '」？',
            message: n ? '该分类下有 ' + n + ' 笔账单，删除后这些账单将归入「其他」。' : '该分类下没有账单。删除后无法恢复。',
            confirmText: '删除', cancelText: '取消', danger: true,
          }).then((ok) => {
            if (!ok || st.closed) return;
            const res = S.deleteCategory(st.id);
            if (!res.ok) { ui.toast(res.error === 'save' ? '删除失败，请重试' : res.error); return; }
            close();
            ui.toast(res.moved ? '分类已删除，' + res.moved + ' 笔账单已归入「其他」' : '分类已删除');
          });
        }

        nameEl.addEventListener('input', () => {
          limitName();
          nameErr.textContent = '';
          nameEl.removeAttribute('aria-invalid');
          renderPreview();
        });
        nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
        sheet.addEventListener('click', (e) => {
          const ic = e.target.closest('[data-icon-choice]');
          if (ic) {
            st.icon = ic.dataset.iconChoice;
            sheet.querySelectorAll('[data-icon-choice]').forEach((b) => b.setAttribute('aria-checked', String(b === ic)));
            renderPreview();
            return;
          }
          const cc = e.target.closest('[data-color-choice]');
          if (cc) {
            st.color = cc.dataset.colorChoice;
            sheet.querySelectorAll('[data-color-choice]').forEach((b) => b.setAttribute('aria-checked', String(b === cc)));
            renderPreview();
            return;
          }
          const act = e.target.closest('[data-act]');
          if (!act) return;
          if (act.dataset.act === 'save') save();
          else if (act.dataset.act === 'delete') remove();
          else if (act.dataset.act === 'close') close();
        });

        renderPreview();
        // 聚焦名称输入框（唤起键盘），但不让它把弹层内容滚到一半
        nameEl.focus({ preventScroll: true });
        sheet.querySelector('.sheet-body').scrollTop = 0;
      },
    });
  }

  /* ================= 数据备份与恢复 ================= */
  let pendingRestore = null;  // 已通过校验、等待用户确认的备份内容

  function renderBackup(container) {
    const at = S.settings.lastBackupAt;
    const n = S.recordCount;
    const many = n >= D.WARN_RECORDS;
    pendingRestore = null;
    container.innerHTML =
      backBar('数据备份与恢复') +
      (many
        ? '<div class="banner banner--warn">' + ui.icons.alert + '<p>已有 ' + n.toLocaleString('en-US') + ' 笔账单，建议尽快导出备份。浏览器最多保存 ' + D.MAX_RECORDS.toLocaleString('en-US') + ' 笔。</p></div>'
        : '') +
      (isWeChat()
        ? '<div class="banner banner--info">' + ui.icons.info + '<p>微信内置浏览器无法下载文件，请复制链接到系统浏览器中打开后再备份。</p></div>'
        : '') +
      (location.protocol === 'file:'
        ? '<div class="banner banner--info">' + ui.icons.info + '<p>当前是直接打开的本地文件，浏览器可能无法稳定保存数据。请改用网址访问。</p></div>'
        : '') +
      '<section class="card panel">' +
        '<h2 class="panel-title">备份</h2>' +
        '<p class="panel-desc">把全部账单和分类导出成一个文件。清理浏览器数据、换手机之前，请先备份。</p>' +
        '<dl class="kv"><dt>上次备份</dt><dd>' + (at ? fmtDateTime(at) : '尚未备份') + '</dd><dt>当前账单</dt><dd>' + n.toLocaleString('en-US') + ' 笔</dd></dl>' +
        '<button type="button" class="btn btn-primary btn-block" data-act="export">' + ui.icons.download + '导出备份</button>' +
      '</section>' +
      '<section class="card panel">' +
        '<h2 class="panel-title">恢复</h2>' +
        '<p class="panel-desc">选择备份文件。校验通过后，备份里的数据会覆盖当前全部数据。</p>' +
        '<input type="file" id="restore-file" accept=".json,application/json" hidden>' +
        '<button type="button" class="btn btn-secondary btn-block" data-act="pick">' + ui.icons.upload + '选择备份文件</button>' +
        '<div id="restore-result" class="restore-result" hidden></div>' +
      '</section>';
  }

  function downloadJson(filename, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  function exportBackup() {
    if (isWeChat()) { ui.toast('请在系统浏览器中打开后再备份'); return; }
    try {
      downloadJson('账单备份_' + U.today() + '.json', JSON.stringify(S.exportBackup(), null, 2));
    } catch (e) {
      ui.toast('导出失败，请重试');
      return;
    }
    S.markBackedUp();
    ui.toast('备份已导出');
    L.app.refresh();
  }

  function showRestoreError(box, errors, total) {
    const more = total && total > errors.length ? '<li>另有 ' + (total - errors.length) + ' 处问题</li>' : '';
    box.hidden = false;
    box.innerHTML =
      '<p class="restore-err-title">无法使用这个文件：</p>' +
      '<ul class="restore-err-list">' + errors.map((x) => '<li>' + U.esc(x) + '</li>').join('') + more + '</ul>' +
      '<p class="restore-note">当前数据没有改动。</p>';
  }

  async function onRestoreFile(file) {
    const box = document.getElementById('restore-result');
    pendingRestore = null;
    if (!box || !file) return;
    if (file.size > 10 * 1024 * 1024) { showRestoreError(box, ['文件过大'], 0); return; }
    let obj = null;
    try { obj = JSON.parse(await file.text()); } catch (e) { showRestoreError(box, ['这不是有效的备份文件'], 0); return; }
    const res = S.checkBackup(obj);
    if (!res.ok) { showRestoreError(box, res.errors, res.totalErrors); return; }
    const info = res.info;
    pendingRestore = obj;
    box.hidden = false;
    box.innerHTML =
      '<dl class="kv"><dt>备份时间</dt><dd>' + (info.exportedAt ? fmtDateTime(info.exportedAt) : '未知') + '</dd>' +
      '<dt>账单</dt><dd>' + info.records.toLocaleString('en-US') + ' 笔</dd>' +
      '<dt>分类</dt><dd>' + info.categories + ' 个</dd>' +
      '<dt>账单合计</dt><dd>' + U.fmtYen(info.total) + '</dd></dl>' +
      '<button type="button" class="btn btn-danger btn-block" data-act="confirm-restore">恢复并覆盖当前数据</button>';
  }

  function onBackupClick(e) {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act;
    if (name === 'export') { exportBackup(); return; }
    if (name === 'pick') { const input = document.getElementById('restore-file'); if (input) input.click(); return; }
    if (name === 'confirm-restore') {
      const obj = pendingRestore;
      if (!obj) return;
      ui.confirm({
        title: '恢复并覆盖当前数据？',
        message: '当前的全部账单和分类会被备份文件替换，无法撤销。',
        confirmText: '恢复并覆盖', cancelText: '取消', danger: true,
      }).then((ok) => {
        if (!ok) return;
        const res = S.importBackup(obj);
        if (!res.ok) { ui.toast(res.errors && res.errors[0] ? res.errors[0] : '恢复失败'); return; }
        pendingRestore = null;
        ui.toast('已恢复 ' + res.count + ' 笔账单');
      });
    }
  }

  function onBackupChange(e) {
    if (e.target && e.target.id === 'restore-file') {
      const file = e.target.files && e.target.files[0];
      onRestoreFile(file);
      e.target.value = '';  // 允许连续选择同一个文件
    }
  }

  /* ================= 关于与帮助 ================= */
  function renderAbout(container) {
    container.innerHTML =
      backBar('关于与帮助') +
      '<section class="card panel prose">' +
        '<h2>怎么记一笔</h2>' +
        '<ol><li>点右下角的「＋」。</li><li>输入金额，选一个分类。</li><li>点「保存」。</li></ol>' +
        '<p>补记以前的消费：点「日期」，选昨天、前天或其他日期。</p>' +
        '<h2>怎么改一笔</h2>' +
        '<p>在账单页点这笔账单，可以修改金额、分类、日期和备注，也可以删除。</p>' +
        '<h2>怎么备份和恢复</h2>' +
        '<p>在「我的 → 数据备份与恢复」里导出备份文件，存到安全的地方。需要恢复时选择备份文件，校验通过后覆盖当前全部数据。</p>' +
        '<h2>数据保存在哪里</h2>' +
        '<p>数据只保存在这台设备的浏览器里，不会上传。</p>' +
        '<p>清除浏览器数据、使用无痕模式、更换手机或浏览器都会丢失数据。请定期备份。</p>' +
        '<p class="version">版本 V1.0</p>' +
      '</section>';
  }

  L.views.me = { render: renderMe };
  L.views.categories = { render: renderCategories, onClick: onCategoriesClick };
  L.views.backup = { render: renderBackup, onClick: onBackupClick, onChange: onBackupChange };
  L.views.about = { render: renderAbout };
})(window.Ledger = window.Ledger || {});
