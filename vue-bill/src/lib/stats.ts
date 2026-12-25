import type { Category, LedgerRecord } from '@/types/ledger'
import { daysInMonth, divisorDays, todayStr } from './date'

export interface DayTotal {
  date: string
  total: number
}

export interface MonthSummary {
  month: string
  total: number
  count: number
  isCurrent: boolean
  todayTotal: number
  avg: number
  daysInMonth: number
  /** 每天（1..月末）的支出合计，单位分 */
  dailyTotals: number[]
  maxDay: DayTotal | null
}

export interface CategoryTotal {
  category: Category
  total: number
  pct: number
}

/** 按日期、时间、创建时间、ID 倒序 */
export function sortRecords(records: LedgerRecord[]): LedgerRecord[] {
  return [...records].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    const ta = a.time || ''
    const tb = b.time || ''
    if (ta !== tb) return ta < tb ? 1 : -1
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
  })
}

export function recordsOfMonth(records: LedgerRecord[], month: string): LedgerRecord[] {
  return sortRecords(records.filter((r) => r.date.slice(0, 7) === month))
}

export function summarizeMonth(
  records: LedgerRecord[],
  month: string,
  today: string = todayStr(),
): MonthSummary {
  const totalDays = daysInMonth(month)
  const dailyTotals = Array.from({ length: totalDays + 1 }, () => 0)
  const dailyByDate = new Map<string, number>()
  let total = 0
  let count = 0
  let todayTotal = 0

  for (const r of records) {
    if (r.date.slice(0, 7) !== month) continue
    count++
    total += r.amount
    const day = Number(r.date.slice(8, 10))
    dailyTotals[day] += r.amount
    dailyByDate.set(r.date, (dailyByDate.get(r.date) ?? 0) + r.amount)
    if (r.date === today) todayTotal += r.amount
  }

  let maxDay: DayTotal | null = null
  for (const [date, sum] of dailyByDate) {
    if (!maxDay || sum > maxDay.total || (sum === maxDay.total && date > maxDay.date)) {
      maxDay = { date, total: sum }
    }
  }

  const isCurrent = month === today.slice(0, 7)
  const divisor = divisorDays(month, today)

  return {
    month,
    total,
    count,
    isCurrent,
    todayTotal,
    avg: Math.round(total / divisor),
    daysInMonth: totalDays,
    dailyTotals,
    maxDay,
  }
}

export function categoryTotals(
  records: LedgerRecord[],
  categories: Category[],
  month: string,
  total?: number,
): CategoryTotal[] {
  const monthRecords = records.filter((r) => r.date.slice(0, 7) === month)
  const monthTotal = total ?? monthRecords.reduce((sum, r) => sum + r.amount, 0)
  const byCat = new Map<string, number>()
  for (const r of monthRecords) {
    byCat.set(r.categoryId, (byCat.get(r.categoryId) ?? 0) + r.amount)
  }
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const rows: CategoryTotal[] = []
  for (const [categoryId, catTotal] of byCat) {
    const category = categoryById.get(categoryId)
    if (!category) continue
    rows.push({
      category,
      total: catTotal,
      pct: monthTotal ? (catTotal / monthTotal) * 100 : 0,
    })
  }
  rows.sort((a, b) => b.total - a.total || a.category.order - b.category.order)
  return rows
}

/** 柱状图纵轴上限（元）：至少 100，向上取到 50 的整数倍 */
export function trendYMax(maxDayCents: number): number {
  const maxYuan = Math.ceil(maxDayCents / 100)
  return Math.max(100, Math.ceil(maxYuan / 50) * 50)
}

/** 非零柱条最低 6% 高度 */
export function trendBarHeight(cents: number, yMaxYuan: number): number {
  if (cents <= 0) return 0
  return Math.min(100, Math.max(6, Math.round((cents / 100 / yMaxYuan) * 100)))
}

/** 横轴刻度：1、5、10、15、20、25、月末 */
export function trendAxisDays(days: number): number[] {
  const marks = [1, 5, 10, 15, 20, 25]
  return marks.filter((d) => d < days).concat(days)
}
