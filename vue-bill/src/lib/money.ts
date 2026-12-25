/** 分 → '1,234.50' */
export function formatMoney(cents: number): string {
  const negative = cents < 0
  const abs = Math.abs(Math.round(cents))
  const yuan = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const fen = String(abs % 100).padStart(2, '0')
  return `${negative ? '-' : ''}${yuan}.${fen}`
}

/** 分 → '¥ 1,234.50' */
export function fmtYen(cents: number): string {
  return `¥ ${formatMoney(cents)}`
}

/** 分 → '32.00'，用于编辑时回填金额输入框 */
export function formatAmountInput(cents: number): string {
  return (cents / 100).toFixed(2)
}

/**
 * '32.5' → 3250（分）。
 * 空、0、负数、超过 2 位小数、超过 999,999.99 都返回 null。
 */
export function parseYuan(text: string | null | undefined): number | null {
  const s = String(text ?? '').trim()
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null
  const [intPart, decPart = ''] = s.split('.')
  const cents = parseInt(intPart, 10) * 100 + parseInt(`${decPart}00`.slice(0, 2), 10)
  return cents > 0 && cents <= 99999999 ? cents : null
}

/**
 * 输入框清洗：只留数字、一个小数点和开头的负号，小数最多 2 位。
 * 整数位不截断：超过上限的金额由校验拦下并提示，避免把 1000000 悄悄改成 100000。
 */
export function sanitizeAmount(raw: string | null | undefined): string {
  let s = String(raw ?? '').replace(/[^\d.-]/g, '')
  const negative = s.charAt(0) === '-'
  s = s.replace(/-/g, '')
  const firstDot = s.indexOf('.')
  if (firstDot !== -1) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '')
  }
  const hasDot = s.includes('.')
  let intPart = s.split('.')[0] ?? ''
  const decPart = hasDot ? s.split('.')[1]!.slice(0, 2) : ''
  if (hasDot && intPart === '') intPart = '0'
  return `${negative ? '-' : ''}${intPart}${hasDot ? `.${decPart}` : ''}`
}

/** 百分比文案：小于 0.1% 显示 <0.1% */
export function formatPercent(pct: number): string {
  return pct > 0 && pct < 0.1 ? '<0.1%' : `${pct.toFixed(1)}%`
}
