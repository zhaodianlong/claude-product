import type { DateRange } from '@/types/api'

export const APP_TIME_ZONE = 'Asia/Shanghai'

export type RangePreset = '7d' | '30d' | 'month' | 'lastMonth' | 'custom'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** 业务时区（Asia/Shanghai）的今天 YYYY-MM-DD */
export function todayInAppZone(now: Date = new Date()): string {
  const parts: Record<string, string> = {}
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  for (const part of formatter.formatToParts(now)) {
    if (part.type !== 'literal') parts[part.type] = part.value
  }
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function isValidDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y!, m! - 1, d!))
  return (
    date.getUTCFullYear() === y && date.getUTCMonth() === m! - 1 && date.getUTCDate() === d
  )
}

export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const value = new Date(Date.UTC(y!, m! - 1, d! + days))
  return value.toISOString().slice(0, 10)
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const value = new Date(Date.UTC(y!, m! - 1 + delta, 1))
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}`
}

export function rangeForPreset(preset: Exclude<RangePreset, 'custom'>, today = todayInAppZone()): DateRange {
  const currentMonth = today.slice(0, 7)
  if (preset === '7d') {
    return { from: shiftDate(today, -6), to: today }
  }
  if (preset === '30d') {
    return { from: shiftDate(today, -29), to: today }
  }
  if (preset === 'month') {
    return { from: `${currentMonth}-01`, to: today }
  }
  const previousMonth = shiftMonth(currentMonth, -1)
  const lastDay = new Date(
    Date.UTC(Number(previousMonth.slice(0, 4)), Number(previousMonth.slice(5, 7)), 0),
  ).getUTCDate()
  return { from: `${previousMonth}-01`, to: `${previousMonth}-${String(lastDay).padStart(2, '0')}` }
}

export function isRangeValid(range: DateRange): boolean {
  return (
    isValidDateString(range.from) &&
    isValidDateString(range.to) &&
    range.from <= range.to
  )
}
