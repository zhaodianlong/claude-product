const APP_TIME_ZONE = 'Asia/Shanghai'

/** 分 → '1,234.50' */
export function formatMoney(cents: number): string {
  const value = Number.isFinite(cents) ? Math.round(cents) : 0
  const negative = value < 0
  const abs = Math.abs(value)
  const yuan = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const fen = String(abs % 100).padStart(2, '0')
  return `${negative ? '-' : ''}${yuan}.${fen}`
}

/** 分 → '¥ 1,234.50' */
export function formatYuan(cents: number): string {
  return `¥ ${formatMoney(cents)}`
}

/** 分 → '¥1,234.50'，用于空间紧凑的表格单元格 */
export function formatYuanTight(cents: number): string {
  return `¥${formatMoney(cents)}`
}

/** 图表刻度用的紧凑金额：超过 1 万元时显示为「x.x万」 */
export function formatCompactYuan(cents: number): string {
  const abs = Math.abs(cents)
  if (abs >= 1_000_000) {
    const wan = cents / 1_000_000
    return `¥${Number.isInteger(wan) ? wan : wan.toFixed(1)}万`
  }
  const yuan = cents / 100
  return `¥${Number.isInteger(yuan) ? yuan.toLocaleString('zh-CN') : yuan.toFixed(1)}`
}

export function formatYuanInput(cents: number): string {
  return (cents / 100).toFixed(2)
}

/** 把用户输入的元（最多 2 位小数）转换为整数分；格式非法返回 null */
export function parseYuanInput(raw: string): number | null {
  const text = raw.trim()
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return null
  const [intPart, decPart = ''] = text.split('.')
  return Number(intPart) * 100 + Number(`${decPart}00`.slice(0, 2))
}

export function formatNumber(value: number): string {
  return Number(value ?? 0).toLocaleString('zh-CN')
}

export function formatPercent(pct: number): string {
  if (!Number.isFinite(pct)) return '0.0%'
  return pct > 0 && pct < 0.1 ? '<0.1%' : `${pct.toFixed(1)}%`
}

function zonedParts(
  iso: string | null | undefined,
  withSeconds = false,
): Record<string, string> | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const parts: Record<string, string> = {}
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' as const } : {}),
    hourCycle: 'h23',
  })
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  return parts
}

/** ISO 时间 → 业务时区 'YYYY-MM-DD HH:mm' */
export function formatDateTime(iso: string | null | undefined, empty = '—'): string {
  const parts = zonedParts(iso)
  if (!parts) return empty
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

/** ISO 时间 → 业务时区 'YYYY-MM-DD HH:mm:ss'，用于审计日志 */
export function formatDateTimeWithSeconds(iso: string | null | undefined, empty = '—'): string {
  const parts = zonedParts(iso, true)
  if (!parts) return empty
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`
}

/** ISO 时间 → 业务时区 'YYYY-MM-DD' */
export function formatDate(iso: string | null | undefined, empty = '—'): string {
  const parts = zonedParts(iso)
  if (!parts) return empty
  return `${parts.year}-${parts.month}-${parts.day}`
}

/** ISO 时间 → 业务时区 'MM-DD HH:mm' */
export function formatShortDateTime(iso: string | null | undefined, empty = '—'): string {
  const parts = zonedParts(iso)
  if (!parts) return empty
  return `${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

/** 'YYYY-MM-DD' → '12月25日' */
export function formatShortDate(date: string | null | undefined, empty = '—'): string {
  if (!date) return empty
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return date
  return `${Number(match[2])}月${Number(match[3])}日`
}

/** 'YYYY-MM' → '2026年12月' */
export function formatMonthLabel(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  if (!match) return month
  return `${match[1]}年${Number(match[2])}月`
}

/** 日期轴标签：'2026-12-25' → '12/25' */
export function formatAxisDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return date
  return `${Number(match[2])}/${Number(match[3])}`
}

export function accountInitial(account: string | null | undefined): string {
  const text = String(account ?? '').trim()
  return text ? Array.from(text)[0]!.toUpperCase() : '?'
}
