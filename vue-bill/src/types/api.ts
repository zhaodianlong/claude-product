import type { Category, LedgerRecord, Settings } from './ledger'

/** 后端返回的账单记录：附带分类对象，便于直接渲染 */
export interface ApiRecord extends LedgerRecord {
  category: Category
}

export interface RecordPayload {
  amount: number
  categoryId: string
  date: string
  note: string
}

export interface HomeSummary {
  totalCents: number
  count: number
  todayTotalCents: number
}

export interface HomeData {
  month: string
  isCurrentMonth: boolean
  summary: HomeSummary
  records: ApiRecord[]
  categories: Category[]
  settings: Settings
}

export interface StatsSummary {
  totalCents: number
  count: number
  avgCents: number
  todayTotalCents: number
  maxDay: { date: string; totalCents: number } | null
}

export interface StatsCategoryRow {
  category: Category
  totalCents: number
  percentage: number
}

export interface DailyTrendPoint {
  day: number
  date: string
  totalCents: number
}

export interface StatsData {
  month: string
  isCurrentMonth: boolean
  daysInMonth: number
  summary: StatsSummary
  categories: StatsCategoryRow[]
  dailyTrend: DailyTrendPoint[]
}
