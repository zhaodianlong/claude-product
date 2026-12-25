import { describe, expect, it } from 'vitest'
import {
  daysInMonth,
  divisorDays,
  formatDateTime,
  formatGroupDate,
  formatMonth,
  formatShortDate,
  isValidDate,
  parseDate,
  shiftDate,
  shiftMonth,
  toDateStr,
} from '@/lib/date'

describe('date helpers', () => {
  it('validates real calendar dates and rejects non-existent ones', () => {
    expect(isValidDate('2026-12-24')).toBe(true)
    expect(isValidDate('2024-02-29')).toBe(true)
    expect(isValidDate('2026-02-29')).toBe(false)
    expect(isValidDate('2026-02-30')).toBe(false)
    expect(isValidDate('2026-13-01')).toBe(false)
    expect(isValidDate('2026-1-1')).toBe(false)
    expect(isValidDate('')).toBe(false)
    expect(parseDate('2026-02-30')).toBeNull()
  })

  it('formats a Date using local calendar fields', () => {
    expect(toDateStr(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })

  it('shifts dates across month and year boundaries', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftDate('2024-03-01', -1)).toBe('2024-02-29')
  })

  it('shifts months and counts days including leap years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-03', -1)).toBe('2026-02')
    expect(daysInMonth('2026-02')).toBe(28)
    expect(daysInMonth('2024-02')).toBe(29)
    expect(daysInMonth('2026-12')).toBe(31)
    expect(formatMonth('2026-12')).toBe('2026年12月')
    expect(formatMonth('2026-01')).toBe('2026年1月')
  })

  it('formats daily group labels with today/yesterday and year rules', () => {
    const today = '2026-12-24'
    expect(formatGroupDate('2026-12-24', today)).toBe('今天 · 12月24日 周四')
    expect(formatGroupDate('2026-12-23', today)).toBe('昨天 · 12月23日 周三')
    expect(formatGroupDate('2026-12-22', today)).toBe('12月22日 周二')
    expect(formatGroupDate('2025-12-22', today)).toBe('2025年12月22日 周一')
  })

  it('formats sheet date labels', () => {
    const today = '2026-12-24'
    expect(formatShortDate('2026-12-24', today)).toBe('今天 · 12月24日')
    expect(formatShortDate('2026-12-23', today)).toBe('昨天 · 12月23日')
    expect(formatShortDate('2026-12-22', today)).toBe('前天 · 12月22日')
    expect(formatShortDate('2026-12-20', today)).toBe('2026年12月20日')
  })

  it('uses elapsed days for the current month and full month for past months', () => {
    expect(divisorDays('2026-12', '2026-12-24')).toBe(24)
    expect(divisorDays('2026-11', '2026-12-24')).toBe(30)
    expect(divisorDays('2024-02', '2026-12-24')).toBe(29)
  })

  it('formats ISO timestamps in local time', () => {
    const iso = new Date(2026, 11, 24, 10, 5).toISOString()
    expect(formatDateTime(iso)).toBe('2026-12-24 10:05')
    expect(formatDateTime(null)).toBe('尚未备份')
    expect(formatDateTime('not-a-date')).toBe('尚未备份')
  })
})
