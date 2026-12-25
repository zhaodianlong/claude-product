import { HttpError } from './httpError.js'

export const MIN_DATE = '2000-01-01'
export const MIN_MONTH = '2000-01'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

const formatterCache = new Map()

export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

/** 取指定时区下的当前本地日期、月份与 HH:mm；业务中的“今天”统一以 APP_TIMEZONE 为准 */
export function getZonedNow(timeZone, now = new Date()) {
  let formatter = formatterCache.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    formatterCache.set(timeZone, formatter)
  }

  const parts = {}
  for (const part of formatter.formatToParts(now)) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }

  const month = `${parts.year}-${parts.month}`
  const date = `${month}-${parts.day}`
  const day = Number(parts.day)

  return {
    date,
    time: `${parts.hour}:${parts.minute}`,
    month,
    year: Number(parts.year),
    monthNumber: Number(parts.month),
    day,
    daysInMonth: daysInMonth(month),
  }
}

/** 严格的 YYYY-MM-DD 日历校验（拒绝 2026-02-30 这类不存在的日期） */
export function isValidDateString(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(5, 7))
  const day = Number(value.slice(8, 10))
  const date = new Date(0)
  date.setUTCHours(0, 0, 0, 0)
  date.setUTCFullYear(year, month - 1, day)
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

export function daysInMonth(month) {
  const year = Number(month.slice(0, 4))
  const monthNumber = Number(month.slice(5, 7))
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
}

export function shiftMonth(month, delta) {
  const year = Number(month.slice(0, 4))
  const monthNumber = Number(month.slice(5, 7))
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

/**
 * 校验并解析查询参数里的月份：
 * - 未传时取当前月；
 * - 格式必须为 YYYY-MM，不早于 2000-01，不晚于当前月。
 */
export function resolveMonth(monthInput, now) {
  let month
  if (monthInput === undefined) {
    month = now.month
  } else if (typeof monthInput === 'string' && MONTH_PATTERN.test(monthInput)) {
    month = monthInput
  } else {
    throw new HttpError(400, 'VALIDATION_ERROR', '月份格式应为 YYYY-MM')
  }

  if (month < MIN_MONTH) {
    throw new HttpError(400, 'VALIDATION_ERROR', `月份不能早于 ${MIN_MONTH}`)
  }
  if (month > now.month) {
    throw new HttpError(400, 'VALIDATION_ERROR', '不能查询未来月份')
  }

  return {
    month,
    startDate: `${month}-01`,
    endDate: `${shiftMonth(month, 1)}-01`,
    daysInMonth: daysInMonth(month),
    isCurrentMonth: month === now.month,
  }
}
