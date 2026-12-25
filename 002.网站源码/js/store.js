/* 个人消费记账 · 数据层：localStorage 持久化、校验、增删改查、备份与恢复（PRD 5.x、F6） */
(function (L) {
  'use strict';
  const U = L.util, D = L.data;

  const state = {
    available: false,  // localStorage 是否可用
    corrupt: false,    // 本地数据损坏（原始数据已另存）
    saveError: null,   // 最近一次保存失败的原因：'quota' | 'unknown'
    data: null,
  };

  const trimName = (s) => String(s == null ? '' : s).trim();
  const nameKey = (s) => trimName(s).toLowerCase();

  function emptyData() {
    return {
      schemaVersion: D.SCHEMA_VERSION,
      records: [],
      categories: D.PRESET_CATEGORIES.map((c, i) => ({
        id: c.id, name: c.name, icon: c.icon, color: c.color, order: i + 1, preset: true,
      })),
      settings: { lastCategoryId: 'c_food', lastPayment: null, lastBackupAt: null },
    };
  }

  /* ---------- 校验 ---------- */

  function checkCategory(c) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return '不是有效的分类';
    if (typeof c.id !== 'string' || !/^[A-Za-z0-9_]{1,40}$/.test(c.id)) return 'ID 不合法';
    const name = trimName(c.name);
    if (!name || U.codePoints(name) > 6) return '名称不合法';
    if (typeof c.icon !== 'string' || !c.icon || U.codePoints(c.icon) > 8) return '图标不合法';
    if (!D.isCategoryColor(c.color) && c.color !== D.OTHER_COLOR) return '颜色不合法';
    if (c.order !== undefined && !Number.isInteger(c.order)) return '排序不合法';
    return null;
  }

  function checkRecord(r, catIds) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return '不是有效的账单';
    if (typeof r.id !== 'string' || !r.id || r.id.length > 60) return 'ID 不合法';
    if (!Number.isInteger(r.amount) || r.amount <= 0 || r.amount > D.MAX_AMOUNT) return '金额不合法';
    if (typeof r.categoryId !== 'string' || !catIds.has(r.categoryId)) return '分类不存在';
    if (!U.isValidDate(r.date) || r.date < D.MIN_DATE) return '日期不合法';
    if (r.time != null && (typeof r.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time))) return '时间不合法';
    if (r.note != null && (typeof r.note !== 'string' || U.codePoints(r.note) > 100)) return '备注不合法';
    if (r.payment != null && D.PAYMENTS.indexOf(r.payment) === -1) return '支付方式不合法';
    return null;
  }

  /** 「其他」固定排在最后；排序后重排 order 为 1..n */
  function reindex(d) {
    d.categories.forEach((c, i) => { c._i = i; });
    d.categories.sort((a, b) => {
      const ao = a.id === D.OTHER_ID ? 1 : 0, bo = b.id === D.OTHER_ID ? 1 : 0;
      if (ao !== bo) return ao - bo;
      return a.order - b.order || a._i - b._i;
    });
    d.categories.forEach((c, i) => { c.order = i + 1; delete c._i; });
  }

  /**
   * 校验并规范化整份数据。任何一条不合法都返回 ok:false 和原因列表，不做部分修复。
   * 备份导入和本地读取共用这一套规则。
   */
  function validateData(obj) {
    const errors = [];
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['数据格式不正确'] };
    if (!Number.isInteger(obj.schemaVersion) || obj.schemaVersion < 1 || obj.schemaVersion > D.SCHEMA_VERSION) errors.push('数据版本不兼容');
    if (!Array.isArray(obj.categories)) errors.push('缺少分类列表');
    if (!Array.isArray(obj.records)) errors.push('缺少账单列表');
    if (errors.length) return { ok: false, errors };

    const categories = [], catIds = new Set(), names = new Set();
    obj.categories.forEach((c, i) => {
      const err = checkCategory(c);
      if (err) { errors.push('第 ' + (i + 1) + ' 个分类：' + err); return; }
      const name = trimName(c.name);
      if (catIds.has(c.id)) { errors.push('分类 ID 重复：' + c.id); return; }
      if (names.has(nameKey(name))) { errors.push('分类名称重复：' + name); return; }
      catIds.add(c.id); names.add(nameKey(name));
      categories.push({
        id: c.id, name, icon: c.icon,
        color: c.id === D.OTHER_ID ? D.OTHER_COLOR : c.color,  // 「其他」固定灰色
        order: Number.isInteger(c.order) ? c.order : i + 1,
        preset: c.preset === true,
      });
    });
    if (categories.length > D.MAX_CATEGORIES) errors.push('分类数量超过 ' + D.MAX_CATEGORIES + ' 个');
    if (!catIds.has(D.OTHER_ID)) {
      // 备份里没有「其他」时自动补充
      const last = D.PRESET_CATEGORIES[D.PRESET_CATEGORIES.length - 1];
      categories.push({ id: D.OTHER_ID, name: last.name, icon: last.icon, color: D.OTHER_COLOR, order: 0, preset: true });
      catIds.add(D.OTHER_ID);
    }

    const records = [], recIds = new Set();
    const now = new Date().toISOString();
    obj.records.forEach((r, i) => {
      const err = checkRecord(r, catIds);
      if (err) { errors.push('第 ' + (i + 1) + ' 笔账单：' + err); return; }
      if (recIds.has(r.id)) { errors.push('账单 ID 重复：' + r.id); return; }
      recIds.add(r.id);
      records.push({
        id: r.id, amount: r.amount, categoryId: r.categoryId, date: r.date,
        time: r.time == null ? null : r.time,
        note: r.note == null ? '' : r.note,
        payment: r.payment == null ? null : r.payment,
        createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
        updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now,
      });
    });
    if (records.length > D.MAX_RECORDS) errors.push('账单数量超过 ' + D.MAX_RECORDS + ' 笔');
    if (errors.length) return { ok: false, errors: errors.slice(0, 6), totalErrors: errors.length };

    const s = obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings) ? obj.settings : {};
    const data = {
      schemaVersion: D.SCHEMA_VERSION,
      records,
      categories,
      settings: {
        lastCategoryId: catIds.has(s.lastCategoryId) ? s.lastCategoryId : D.OTHER_ID,
        lastPayment: D.PAYMENTS.indexOf(s.lastPayment) !== -1 ? s.lastPayment : null,
        lastBackupAt: typeof s.lastBackupAt === 'string' && !isNaN(Date.parse(s.lastBackupAt)) ? s.lastBackupAt : null,
      },
    };
    reindex(data);
    return { ok: true, errors: [], data };
  }

  /* ---------- 读写 ---------- */

  function storageAvailable() {
    try {
      const k = '__ledger_probe__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }

  function init() {
    state.available = storageAvailable();
    state.corrupt = false;
    state.saveError = null;
    if (!state.available) { state.data = emptyData(); return; }

    let raw = null;
    try { raw = localStorage.getItem(D.STORAGE_KEY); } catch (e) { state.available = false; state.data = emptyData(); return; }
    if (raw == null) { state.data = emptyData(); return; }

    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
    const res = parsed ? validateData(parsed) : { ok: false };
    if (!res.ok) {
      // 不覆盖：把原始数据另存一份，再从空数据开始
      state.corrupt = true;
      try { localStorage.setItem(D.CORRUPT_PREFIX + Date.now(), raw); } catch (e) { /* 空间不足时忽略 */ }
      state.data = emptyData();
      return;
    }
    state.data = res.data;
  }

  function save() {
    if (!state.available) return true;  // 存储不可用：只在内存里操作
    try {
      localStorage.setItem(D.STORAGE_KEY, JSON.stringify(state.data));
      state.saveError = null;
      return true;
    } catch (e) {
      state.saveError = e && e.name === 'QuotaExceededError' ? 'quota' : 'unknown';
      return false;
    }
  }

  /** 所有写操作的唯一入口：先改内存，再落盘；落盘失败则回滚 */
  function commit(mutator) {
    const snapshot = JSON.stringify(state.data);
    const result = mutator(state.data) || { ok: true };
    if (result.ok === false) return result;
    if (!save()) {
      state.data = JSON.parse(snapshot);
      return { ok: false, error: 'save', saveError: state.saveError };
    }
    U.bus.emit('change');
    return result;
  }

  /* ---------- 查询 ---------- */

  const categoryById = (id) => {
    const c = state.data.categories.find((x) => x.id === id);
    return c ? Object.assign({}, c, { tint: D.tintOf(c.color) }) : null;
  };

  function sortRecords(list) {
    return list.slice().sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      const ta = a.time || '', tb = b.time || '';
      if (ta !== tb) return ta < tb ? 1 : -1;
      const ca = a.createdAt || '', cb = b.createdAt || '';
      if (ca !== cb) return ca < cb ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    });
  }
  const recordsOfMonth = (month) => sortRecords(state.data.records.filter((r) => r.date.slice(0, 7) === month));

  function summary(month) {
    let total = 0, count = 0, todayTotal = 0;
    const daily = new Map();
    const t = U.today();
    for (const r of state.data.records) {
      if (r.date.slice(0, 7) !== month) continue;
      count++;
      total += r.amount;
      daily.set(r.date, (daily.get(r.date) || 0) + r.amount);
      if (r.date === t) todayTotal += r.amount;
    }
    let maxDay = null;
    for (const [date, sum] of daily) {
      if (!maxDay || sum > maxDay.total || (sum === maxDay.total && date > maxDay.date)) maxDay = { date, total: sum };
    }
    const isCurrent = month === U.currentMonth();
    const days = isCurrent ? Math.max(1, +t.slice(8, 10)) : U.daysInMonth(month);
    return { total, count, daily, maxDay, isCurrent, todayTotal, avg: Math.round(total / days) };
  }

  function categoryTotals(month) {
    const sum = summary(month);
    const byCat = new Map();
    for (const r of state.data.records) {
      if (r.date.slice(0, 7) !== month) continue;
      byCat.set(r.categoryId, (byCat.get(r.categoryId) || 0) + r.amount);
    }
    const rows = [];
    for (const [cid, total] of byCat) {
      const category = categoryById(cid);
      if (category) rows.push({ category, total, pct: sum.total ? total / sum.total * 100 : 0 });
    }
    rows.sort((a, b) => b.total - a.total || a.category.order - b.category.order);
    return rows;
  }

  /* ---------- 账单 ---------- */

  function checkRecordInput(input, allowDate) {
    if (!Number.isInteger(input.amount) || input.amount <= 0 || input.amount > D.MAX_AMOUNT) return '请输入正确的金额';
    if (!categoryById(input.categoryId)) return '请选择分类';
    if (!U.isValidDate(input.date) || input.date < D.MIN_DATE) return '日期不正确';
    if (allowDate !== input.date && input.date > U.today()) return '日期不能晚于今天';
    const note = String(input.note == null ? '' : input.note).trim();
    if (U.codePoints(note) > 100) return '备注最多 100 字';
    return null;
  }

  function addRecord(input) {
    const err = checkRecordInput(input);
    if (err) return { ok: false, error: err };
    if (state.data.records.length >= D.MAX_RECORDS) {
      return { ok: false, error: '账单已达 ' + D.MAX_RECORDS.toLocaleString('en-US') + ' 笔上限，请先导出备份' };
    }
    return commit((d) => {
      const now = new Date().toISOString();
      const record = {
        id: U.uid('r_'), amount: input.amount, categoryId: input.categoryId, date: input.date,
        time: U.timeNow(), note: String(input.note || '').trim(), payment: null, createdAt: now, updatedAt: now,
      };
      d.records.push(record);
      d.settings.lastCategoryId = input.categoryId;
      return { ok: true, record };
    });
  }

  function updateRecord(id, input) {
    const existing = state.data.records.find((r) => r.id === id);
    if (!existing) return { ok: false, error: '这笔账单已不存在' };
    const err = checkRecordInput(input, existing.date);
    if (err) return { ok: false, error: err };
    return commit((d) => {
      const r = d.records.find((x) => x.id === id);
      r.amount = input.amount;
      r.categoryId = input.categoryId;
      r.date = input.date;
      r.note = String(input.note || '').trim();
      r.updatedAt = new Date().toISOString();
      d.settings.lastCategoryId = input.categoryId;
      return { ok: true, record: r };
    });
  }

  function deleteRecord(id) {
    if (!state.data.records.some((r) => r.id === id)) return { ok: false, error: '这笔账单已不存在' };
    return commit((d) => {
      d.records = d.records.filter((r) => r.id !== id);
      return { ok: true };
    });
  }

  /* ---------- 分类 ---------- */

  const countRecordsOf = (categoryId) => state.data.records.reduce((n, r) => n + (r.categoryId === categoryId ? 1 : 0), 0);

  function checkCategoryInput(input, selfId) {
    const name = trimName(input.name);
    if (!name || U.codePoints(name) > 6) return '请输入 1 到 6 个字的分类名称';
    if (state.data.categories.some((c) => c.id !== selfId && nameKey(c.name) === nameKey(name))) return '分类名称已存在';
    if (D.EMOJIS.indexOf(input.icon) === -1) return '请选择图标';
    if (!D.isCategoryColor(input.color)) return '请选择颜色';
    return null;
  }

  function addCategory(input) {
    const err = checkCategoryInput(input, null);
    if (err) return { ok: false, error: err };
    if (state.data.categories.length >= D.MAX_CATEGORIES) return { ok: false, error: '分类最多 ' + D.MAX_CATEGORIES + ' 个' };
    return commit((d) => {
      // 新分类排在「其他」之前的最后一位
      const order = d.categories.reduce((m, c) => Math.max(m, c.order), 0) + 1;
      const category = { id: U.uid('c_'), name: trimName(input.name), icon: input.icon, color: input.color, order, preset: false };
      d.categories.push(category);
      reindex(d);
      return { ok: true, category };
    });
  }

  function updateCategory(id, input) {
    if (id === D.OTHER_ID) return { ok: false, error: '「其他」是兜底分类，不能修改' };
    const existing = state.data.categories.find((c) => c.id === id);
    if (!existing) return { ok: false, error: '分类已不存在' };
    const err = checkCategoryInput(input, id);
    if (err) return { ok: false, error: err };
    return commit((d) => {
      const c = d.categories.find((x) => x.id === id);
      c.name = trimName(input.name);
      c.icon = input.icon;
      c.color = input.color;
      return { ok: true, category: c };
    });
  }

  function deleteCategory(id) {
    if (id === D.OTHER_ID) return { ok: false, error: '「其他」不能删除' };
    if (!state.data.categories.some((c) => c.id === id)) return { ok: false, error: '分类已不存在' };
    return commit((d) => {
      let moved = 0;
      for (const r of d.records) {
        if (r.categoryId === id) { r.categoryId = D.OTHER_ID; moved++; }
      }
      d.categories = d.categories.filter((c) => c.id !== id);
      if (d.settings.lastCategoryId === id) d.settings.lastCategoryId = D.OTHER_ID;
      reindex(d);
      return { ok: true, moved };
    });
  }

  function moveCategory(id, dir) {
    if (id === D.OTHER_ID) return { ok: false, error: '「其他」固定排在最后' };
    const list = state.data.categories.filter((c) => c.id !== D.OTHER_ID);
    const i = list.findIndex((c) => c.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return { ok: false, error: '已经到头了' };
    return commit((d) => {
      const a = d.categories.find((c) => c.id === list[i].id);
      const b = d.categories.find((c) => c.id === list[j].id);
      const tmp = a.order; a.order = b.order; b.order = tmp;
      reindex(d);
      return { ok: true };
    });
  }

  /* ---------- 备份与恢复 ---------- */

  function exportBackup() {
    const copy = JSON.parse(JSON.stringify(state.data));
    return {
      app: 'ledger',
      schemaVersion: D.SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      categories: copy.categories,
      records: copy.records,
      settings: copy.settings,
    };
  }

  function checkBackup(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || obj.app !== 'ledger') {
      return { ok: false, errors: ['这不是有效的备份文件'] };
    }
    const res = validateData(obj);
    if (!res.ok) return { ok: false, errors: res.errors, totalErrors: res.totalErrors };
    const total = res.data.records.reduce((s, r) => s + r.amount, 0);
    return {
      ok: true,
      data: res.data,
      info: {
        exportedAt: typeof obj.exportedAt === 'string' && !isNaN(Date.parse(obj.exportedAt)) ? obj.exportedAt : null,
        records: res.data.records.length,
        categories: res.data.categories.length,
        total,
      },
    };
  }

  function importBackup(obj) {
    const res = checkBackup(obj);
    if (!res.ok) return res;
    const prev = state.data;
    state.data = res.data;
    if (!save()) {
      state.data = prev;  // 写入失败：保持原数据不变
      return { ok: false, errors: ['保存失败，当前数据没有改动'] };
    }
    U.bus.emit('change');
    return { ok: true, count: res.data.records.length };
  }

  function markBackedUp() {
    state.data.settings.lastBackupAt = new Date().toISOString();
    save();
  }

  /** 备份提醒：从未备份且已有 20 笔以上，或距上次备份超过 30 天 */
  function backupReminder() {
    const at = state.data.settings.lastBackupAt;
    if (!at) return state.data.records.length >= 20 ? { never: true, days: 0 } : null;
    const days = Math.floor((Date.now() - Date.parse(at)) / 86400000);
    return days > 30 ? { never: false, days } : null;
  }

  L.store = {
    state,
    init,
    subscribe: (fn) => U.bus.on('change', fn),
    get records() { return state.data.records; },
    get categories() { return state.data.categories; },
    get settings() { return state.data.settings; },
    get recordCount() { return state.data.records.length; },
    categoryById, countRecordsOf, recordsOfMonth, summary, categoryTotals,
    addRecord, updateRecord, deleteRecord,
    addCategory, updateCategory, deleteCategory, moveCategory,
    exportBackup, checkBackup, importBackup, markBackedUp, backupReminder,
    validateData,  // 供测试和排查使用
  };
})(window.Ledger = window.Ledger || {});
