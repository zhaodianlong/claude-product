/* 个人消费记账 · 工具函数（纯函数，不依赖 DOM） */
(function (L) {
  'use strict';

  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const pad = (n) => (n < 10 ? '0' : '') + n;

  const toDateStr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  /** 'YYYY-MM-DD' → 本地时区的 Date；不存在的日期（如 2 月 30 日）返回 null */
  function parseDate(s) {
    const m = typeof s === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null;
    if (!m) return null;
    const y = +m[1], mo = +m[2], day = +m[3];
    const d = new Date(y, mo - 1, day);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return null;
    return d;
  }
  const isValidDate = (s) => parseDate(s) !== null;
  const today = () => toDateStr(new Date());
  const currentMonth = () => today().slice(0, 7);

  function shiftDate(s, days) {
    const d = parseDate(s);
    if (!d) return s;
    d.setDate(d.getDate() + days);
    return toDateStr(d);
  }
  function shiftMonth(m, n) {
    const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }
  const daysInMonth = (m) => new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate();
  function timeNow() {
    const d = new Date();
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /** 分 → '1,234.50' */
  function fmtMoney(cents) {
    const neg = cents < 0;
    const abs = Math.abs(Math.round(cents));
    const yuan = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + yuan + '.' + pad(abs % 100);
  }
  const fmtYen = (cents) => '¥' + fmtMoney(cents);

  const fmtMonth = (m) => +m.slice(0, 4) + '年' + (+m.slice(5, 7)) + '月';
  const fmtShortDay = (s) => (+s.slice(5, 7)) + '月' + (+s.slice(8, 10)) + '日';

  /** 分组头：'今天 · 12月24日 周四' / '昨天 · …' / '12月22日 周二' / 跨年加年份 */
  function fmtDayLabel(s) {
    const d = parseDate(s);
    if (!d) return s;
    const t = today();
    const base = fmtShortDay(s) + ' ' + WEEKDAYS[d.getDay()];
    if (s === t) return '今天 · ' + base;
    if (s === shiftDate(t, -1)) return '昨天 · ' + base;
    if (s.slice(0, 4) !== t.slice(0, 4)) return s.slice(0, 4) + '年' + base;
    return base;
  }

  /** '32.5' → 3250（分）。空、0、超过 2 位小数、超过 999,999.99 都返回 null */
  function parseYuan(text) {
    const s = String(text == null ? '' : text).trim();
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
    const parts = s.split('.');
    const cents = parseInt(parts[0], 10) * 100 + parseInt(((parts[1] || '') + '00').slice(0, 2), 10);
    return cents > 0 && cents <= 99999999 ? cents : null;
  }

  /** 输入框清洗：只留数字、一个小数点和开头的负号（负数交给校验去报错），整数最多 6 位，小数最多 2 位 */
  function sanitizeAmount(raw) {
    let s = String(raw == null ? '' : raw).replace(/[^\d.-]/g, '');
    const neg = s.charAt(0) === '-';
    s = s.replace(/-/g, '');
    const first = s.indexOf('.');
    if (first !== -1) s = s.slice(0, first + 1) + s.slice(first + 1).replace(/\./g, '');
    const hasDot = s.includes('.');
    let int = s.split('.')[0].slice(0, 6);
    const dec = hasDot ? s.split('.')[1].slice(0, 2) : '';
    if (hasDot && int === '') int = '0';
    return (neg ? '-' : '') + int + (hasDot ? '.' + dec : '');
  }

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  /** 用户输入（备注、分类名）插入 HTML 前必须转义 */
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ESCAPES[c]);
  const codePoints = (s) => Array.from(String(s)).length;

  function uid(prefix) {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let rnd = '';
    for (let i = 0; i < 6; i++) rnd += chars.charAt(Math.floor(Math.random() * chars.length));
    return prefix + Date.now().toString(36) + rnd;
  }

  function debounce(fn, ms) {
    let timer = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(self, args), ms);
    };
  }

  /** 极简事件总线 */
  const listeners = {};
  const bus = {
    on(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
    emit(evt, payload) { (listeners[evt] || []).slice().forEach((fn) => fn(payload)); },
  };

  L.util = {
    parseDate, isValidDate, today, currentMonth, shiftDate, shiftMonth, daysInMonth, timeNow,
    fmtMoney, fmtYen, fmtMonth, fmtShortDay, fmtDayLabel, parseYuan, sanitizeAmount,
    esc, codePoints, uid, debounce, bus,
  };
})(window.Ledger = window.Ledger || {});
