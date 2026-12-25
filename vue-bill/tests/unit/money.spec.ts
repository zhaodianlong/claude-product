import { describe, expect, it } from 'vitest'
import { formatAmountInput, formatMoney, formatPercent, fmtYen, parseYuan, sanitizeAmount } from '@/lib/money'

describe('money', () => {
  it('parses valid yuan strings into integer cents', () => {
    expect(parseYuan('32')).toBe(3200)
    expect(parseYuan('32.5')).toBe(3250)
    expect(parseYuan('0.29')).toBe(29)
    expect(parseYuan(' 999999.99 ')).toBe(99999999)
    expect(parseYuan('0.01')).toBe(1)
  })

  it('rejects empty, zero, negative, too many decimals and over-limit amounts', () => {
    expect(parseYuan('')).toBeNull()
    expect(parseYuan('0')).toBeNull()
    expect(parseYuan('0.00')).toBeNull()
    expect(parseYuan('-5')).toBeNull()
    expect(parseYuan('1.234')).toBeNull()
    expect(parseYuan('32.')).toBeNull()
    expect(parseYuan('1000000')).toBeNull()
    expect(parseYuan('abc')).toBeNull()
    expect(parseYuan(null)).toBeNull()
  })

  it('sanitizes amount input while typing', () => {
    expect(sanitizeAmount('12a.3.4')).toBe('12.34')
    expect(sanitizeAmount('.5')).toBe('0.5')
    expect(sanitizeAmount('1234567')).toBe('1234567')
    expect(parseYuan(sanitizeAmount('1234567'))).toBeNull()
    expect(sanitizeAmount('-12.345')).toBe('-12.34')
    expect(sanitizeAmount('')).toBe('')
  })

  it('formats cents with thousands separators and two decimals', () => {
    expect(formatMoney(0)).toBe('0.00')
    expect(formatMoney(5)).toBe('0.05')
    expect(formatMoney(3200)).toBe('32.00')
    expect(formatMoney(123456)).toBe('1,234.56')
    expect(formatMoney(99999999)).toBe('999,999.99')
    expect(formatMoney(-3200)).toBe('-32.00')
    expect(fmtYen(3200)).toBe('¥ 32.00')
    expect(formatAmountInput(3250)).toBe('32.50')
  })

  it('formats percentages with one decimal and <0.1% floor', () => {
    expect(formatPercent(31.44)).toBe('31.4%')
    expect(formatPercent(100)).toBe('100.0%')
    expect(formatPercent(0.05)).toBe('<0.1%')
    expect(formatPercent(0)).toBe('0.0%')
  })
})
