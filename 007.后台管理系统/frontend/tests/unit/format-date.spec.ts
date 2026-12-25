import { describe, expect, it } from 'vitest'
import {
  accountInitial,
  formatAxisDate,
  formatCompactYuan,
  formatDateTime,
  formatDateTimeWithSeconds,
  formatMoney,
  formatMonthLabel,
  formatPercent,
  formatShortDate,
  formatYuan,
  formatYuanInput,
  formatYuanTight,
  parseYuanInput,
} from '@/lib/format'
import {
  isValidDateString,
  isRangeValid,
  rangeForPreset,
  shiftDate,
  shiftMonth,
  todayInAppZone,
} from '@/lib/date'

describe('金额与数字格式化', () => {
  it('分转换为带千分位的元，保留两位小数', () => {
    expect(formatMoney(0)).toBe('0.00')
    expect(formatMoney(5)).toBe('0.05')
    expect(formatMoney(-123456)).toBe('-1,234.56')
    expect(formatYuan(123456)).toBe('¥ 1,234.56')
    expect(formatYuanTight(123456789)).toBe('¥1,234,567.89')
    expect(formatYuanInput(12345)).toBe('123.45')
  })

  it('图表紧凑金额在超过一万元时使用「万」', () => {
    expect(formatCompactYuan(0)).toBe('¥0')
    expect(formatCompactYuan(12345)).toBe('¥123.5')
    expect(formatCompactYuan(1_000_000)).toBe('¥1万')
    expect(formatCompactYuan(2_500_000)).toBe('¥2.5万')
    expect(formatCompactYuan(-3_500_000)).toBe('¥-3.5万')
  })

  it('元输入只接受最多两位小数的非负金额', () => {
    expect(parseYuanInput('0')).toBe(0)
    expect(parseYuanInput('12')).toBe(1200)
    expect(parseYuanInput('12.3')).toBe(1230)
    expect(parseYuanInput('12.34')).toBe(1234)
    expect(parseYuanInput(' 100.05 ')).toBe(10005)
    expect(parseYuanInput('')).toBeNull()
    expect(parseYuanInput('-1')).toBeNull()
    expect(parseYuanInput('1.234')).toBeNull()
    expect(parseYuanInput('abc')).toBeNull()
    expect(parseYuanInput('1,000')).toBeNull()
  })

  it('百分比小于 0.1% 时显示 <0.1%', () => {
    expect(formatPercent(0)).toBe('0.0%')
    expect(formatPercent(0.05)).toBe('<0.1%')
    expect(formatPercent(12.345)).toBe('12.3%')
    expect(formatPercent(100)).toBe('100.0%')
  })

  it('账号首字母与空值兜底', () => {
    expect(accountInitial('demo')).toBe('D')
    expect(accountInitial('  财务')).toBe('财')
    expect(accountInitial('')).toBe('?')
    expect(accountInitial(null)).toBe('?')
  })
})

describe('时间与日期格式化（Asia/Shanghai）', () => {
  it('UTC 时间转换为业务时区', () => {
    expect(formatDateTime('2026-12-24T17:30:00.000Z')).toBe('2026-12-25 01:30')
    expect(formatDateTimeWithSeconds('2026-12-24T17:30:05.000Z')).toBe('2026-12-25 01:30:05')
    expect(formatDateTime(null)).toBe('—')
    expect(formatDateTime(null, '从未登录')).toBe('从未登录')
    expect(formatDateTime('not-a-date')).toBe('—')
  })

  it('日期、月份与坐标轴标签格式', () => {
    expect(formatShortDate('2026-12-25')).toBe('12月25日')
    expect(formatShortDate('2026-01-05')).toBe('1月5日')
    expect(formatShortDate(null)).toBe('—')
    expect(formatMonthLabel('2026-12')).toBe('2026年12月')
    expect(formatMonthLabel('2026-01')).toBe('2026年1月')
    expect(formatMonthLabel('bad')).toBe('bad')
    expect(formatAxisDate('2026-03-05')).toBe('3/5')
  })
})

describe('日期计算', () => {
  it('todayInAppZone 按上海时区跨日', () => {
    expect(todayInAppZone(new Date('2026-12-24T15:59:59Z'))).toBe('2026-12-24')
    expect(todayInAppZone(new Date('2026-12-24T16:00:00Z'))).toBe('2026-12-25')
    expect(todayInAppZone(new Date('2026-12-31T16:30:00Z'))).toBe('2027-01-01')
  })

  it('日期合法性校验包含闰年', () => {
    expect(isValidDateString('2026-12-25')).toBe(true)
    expect(isValidDateString('2028-02-29')).toBe(true)
    expect(isValidDateString('2026-02-29')).toBe(false)
    expect(isValidDateString('2026-13-01')).toBe(false)
    expect(isValidDateString('2026-1-1')).toBe(false)
  })

  it('shiftDate 与 shiftMonth 跨月跨年正确', () => {
    expect(shiftDate('2026-12-25', 7)).toBe('2027-01-01')
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftDate('2028-03-01', -1)).toBe('2028-02-29')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-12', -12)).toBe('2025-12')
  })

  it('预设时间范围包含今天且首尾闭合', () => {
    expect(rangeForPreset('7d', '2026-12-25')).toEqual({ from: '2026-12-19', to: '2026-12-25' })
    expect(rangeForPreset('30d', '2026-12-25')).toEqual({ from: '2026-11-26', to: '2026-12-25' })
    expect(rangeForPreset('month', '2026-12-25')).toEqual({ from: '2026-12-01', to: '2026-12-25' })
    expect(rangeForPreset('lastMonth', '2026-12-25')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    })
    expect(rangeForPreset('lastMonth', '2026-01-15')).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    })
    expect(rangeForPreset('lastMonth', '2028-03-10')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    })
  })

  it('范围校验要求起止均合法且开始不晚于结束', () => {
    expect(isRangeValid({ from: '2026-12-01', to: '2026-12-25' })).toBe(true)
    expect(isRangeValid({ from: '2026-12-25', to: '2026-12-25' })).toBe(true)
    expect(isRangeValid({ from: '2026-12-26', to: '2026-12-25' })).toBe(false)
    expect(isRangeValid({ from: '2026-02-30', to: '2026-03-01' })).toBe(false)
  })
})
