const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export const pad2 = (n: number): string => (n < 10 ? '0' : '') + n

/** Date → 本地 YYYY-MM-DD */
export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** 'YYYY-MM-DD' → 本地时区的 Date；不存在的日期（如 2 月 30 日）返回 null */
export function parseDate(s: unknown): Date | null {
  const m = typeof s === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const day = Number(m[3])
  const d = new Date(y, mo - 1, day)
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return null
  return d
}

export function isValidDate(s: unknown): s is string {
  return parseDate(s) !== null
}

export function todayStr(now: Date = new Date()): string {
  return toDateStr(now)
}

export function currentMonth(now: Date = new Date()): string {
  return todayStr(now).slice(0, 7)
}

export function shiftDate(date: string, days: number): string {
  const d = parseDate(date)
  if (!d) return date
  d.setDate(d.getDate() + days)
  return toDateStr(d)
}

/** 'YYYY-MM' 加减月份 */
export function shiftMonth(month: string, n: number): string {
  const y = Number(month.slice(0, 4))
  const m = Number(month.slice(5, 7))
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`
}

export function daysInMonth(month: string): number {
  const y = Number(month.slice(0, 4))
  const m = Number(month.slice(5, 7))
  return new Date(y, m, 0).getDate()
}

export function timeNow(now: Date = new Date()): string {
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`
}

/** 'YYYY-MM' → '2026年12月' */
export function formatMonth(month: string): string {
  return `${Number(month.slice(0, 4))}年${Number(month.slice(5, 7))}月`
}

/** 'YYYY-MM-DD' → '12月24日' */
export function formatShortDay(date: string): string {
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`
}

/**
 * 每日分组头：'今天 · 12月24日 周四' / '昨天 · …' / '12月22日 周二' / 跨年加年份。
 * today 参数用于测试时注入“今天”。
 */
export function formatGroupDate(date: string, today: string = todayStr()): string {
  const d = parseDate(date)
  if (!d) return date
  const base = `${formatShortDay(date)} ${WEEKDAYS[d.getDay()]}`
  if (date === today) return `今天 · ${base}`
  if (date === shiftDate(today, -1)) return `昨天 · ${base}`
  if (date.slice(0, 4) !== today.slice(0, 4)) return `${date.slice(0, 4)}年${base}`
  return base
}

/** 记一笔弹层里的日期展示：今天 / 昨天 / 前天带前缀，其余显示完整年月日 */
export function formatShortDate(date: string, today: string = todayStr()): string {
  if (date === today) return `今天 · ${formatShortDay(date)}`
  if (date === shiftDate(today, -1)) return `昨天 · ${formatShortDay(date)}`
  if (date === shiftDate(today, -2)) return `前天 · ${formatShortDay(date)}`
  return `${Number(date.slice(0, 4))}年${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`
}

/** ISO 时间 → 本地 'YYYY-MM-DD HH:mm' */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '尚未备份'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '尚未备份'
  return `${toDateStr(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** ISO 时间 → 本地 'YYYY-MM-DD' */
export function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return toDateStr(d)
}

/**
 * 日均的分母：当前月取已过天数（含今天），过去月份取整月天数。
 */
export function divisorDays(month: string, today: string = todayStr()): number {
  if (month === today.slice(0, 7)) return Math.max(1, Number(today.slice(8, 10)))
  return daysInMonth(month)
}
