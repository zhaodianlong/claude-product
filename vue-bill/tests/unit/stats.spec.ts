import { describe, expect, it } from 'vitest'
import { createEmptyData } from '@/constants/ledger'
import {
  categoryTotals,
  recordsOfMonth,
  sortRecords,
  summarizeMonth,
  trendAxisDays,
  trendBarHeight,
  trendYMax,
} from '@/lib/stats'
import type { LedgerRecord } from '@/types/ledger'

function record(partial: Partial<LedgerRecord> & Pick<LedgerRecord, 'id' | 'amount' | 'date'>): LedgerRecord {
  return {
    categoryId: 'c_food',
    time: '12:00',
    note: '',
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
    ...partial,
  }
}

const TODAY = '2026-12-24'

const RECORDS: LedgerRecord[] = [
  record({ id: 'r1', amount: 3200, categoryId: 'c_food', date: '2026-12-24', time: '12:30' }),
  record({ id: 'r2', amount: 400, categoryId: 'c_transport', date: '2026-12-24', time: '08:45' }),
  record({ id: 'r3', amount: 2800, categoryId: 'c_food', date: '2026-12-24', time: '15:10' }),
  record({ id: 'r4', amount: 2200, categoryId: 'c_grocery', date: '2026-12-24', time: '18:20' }),
  record({ id: 'r5', amount: 8900, categoryId: 'c_shopping', date: '2026-12-23', time: '19:00' }),
  record({ id: 'r6', amount: 6330, categoryId: 'c_medical', date: '2026-12-23', time: '14:15' }),
  record({ id: 'r7', amount: 4500, categoryId: 'c_entertainment', date: '2026-12-22', time: '20:00' }),
  record({ id: 'r8', amount: 1000, categoryId: 'c_food', date: '2026-11-15', time: '09:00' }),
  record({ id: 'r9', amount: 2000, categoryId: 'c_food', date: '2026-11-15', time: '10:00' }),
]

describe('stats', () => {
  it('sorts records by date, time, createdAt, id descending', () => {
    const sorted = sortRecords([
      record({ id: 'a', amount: 100, date: '2026-12-24', time: '09:00', createdAt: '1' }),
      record({ id: 'b', amount: 100, date: '2026-12-24', time: '10:00', createdAt: '1' }),
      record({ id: 'c', amount: 100, date: '2026-12-24', time: '10:00', createdAt: '2' }),
      record({ id: 'd', amount: 100, date: '2026-12-25', time: '01:00', createdAt: '1' }),
    ])
    expect(sorted.map((r) => r.id)).toEqual(['d', 'c', 'b', 'a'])
  })

  it('summarizes the current month with average over elapsed days', () => {
    const summary = summarizeMonth(RECORDS, '2026-12', TODAY)
    expect(summary.total).toBe(28330)
    expect(summary.count).toBe(7)
    expect(summary.todayTotal).toBe(8600)
    expect(summary.avg).toBe(1180)
    expect(summary.maxDay).toEqual({ date: '2026-12-23', total: 15230 })
    expect(summary.dailyTotals[24]).toBe(8600)
    expect(summary.dailyTotals[23]).toBe(15230)
    expect(summary.dailyTotals[1]).toBe(0)
    expect(summary.isCurrent).toBe(true)
  })

  it('summarizes a past month with average over all days in that month', () => {
    const summary = summarizeMonth(RECORDS, '2026-11', TODAY)
    expect(summary.total).toBe(3000)
    expect(summary.count).toBe(2)
    expect(summary.todayTotal).toBe(0)
    expect(summary.avg).toBe(100)
    expect(summary.maxDay).toEqual({ date: '2026-11-15', total: 3000 })
    expect(summary.isCurrent).toBe(false)
  })

  it('returns an empty summary for months without records', () => {
    const summary = summarizeMonth(RECORDS, '2026-10', TODAY)
    expect(summary.total).toBe(0)
    expect(summary.count).toBe(0)
    expect(summary.avg).toBe(0)
    expect(summary.maxDay).toBeNull()
  })

  it('breaks max-day ties by the later date', () => {
    const tie = [
      record({ id: 'a', amount: 1000, date: '2026-12-02' }),
      record({ id: 'b', amount: 1000, date: '2026-12-05' }),
    ]
    expect(summarizeMonth(tie, '2026-12', TODAY).maxDay).toEqual({
      date: '2026-12-05',
      total: 1000,
    })
  })

  it('aggregates category totals descending and keeps share of total', () => {
    const data = createEmptyData()
    const rows = categoryTotals(RECORDS, data.categories, '2026-12', 28330)
    expect(rows.map((r) => r.category.id)).toEqual([
      'c_shopping',
      'c_medical',
      'c_food',
      'c_entertainment',
      'c_grocery',
      'c_transport',
    ])
    expect(rows[0]!.total).toBe(8900)
    expect(rows[0]!.pct).toBeCloseTo(31.415, 2)
    expect(rows.reduce((sum, r) => sum + r.total, 0)).toBe(28330)
  })

  it('breaks category ties by category order', () => {
    const data = createEmptyData()
    const tie = [
      record({ id: 'a', amount: 500, categoryId: 'c_transport', date: '2026-12-01' }),
      record({ id: 'b', amount: 500, categoryId: 'c_food', date: '2026-12-01' }),
    ]
    expect(categoryTotals(tie, data.categories, '2026-12').map((r) => r.category.id)).toEqual([
      'c_food',
      'c_transport',
    ])
  })

  it('computes trend scale, bar heights and axis days', () => {
    expect(trendYMax(0)).toBe(100)
    expect(trendYMax(8600)).toBe(100)
    expect(trendYMax(15230)).toBe(200)
    expect(trendYMax(20000)).toBe(200)
    expect(trendYMax(20001)).toBe(250)
    expect(trendBarHeight(0, 200)).toBe(0)
    expect(trendBarHeight(100, 200)).toBe(6)
    expect(trendBarHeight(15230, 200)).toBe(76)
    expect(trendBarHeight(20000, 200)).toBe(100)
    expect(trendAxisDays(31)).toEqual([1, 5, 10, 15, 20, 25, 31])
    expect(trendAxisDays(28)).toEqual([1, 5, 10, 15, 20, 25, 28])
    expect(trendAxisDays(20)).toEqual([1, 5, 10, 15, 20])
  })

  it('returns only records of the requested month in sorted order', () => {
    const list = recordsOfMonth(RECORDS, '2026-12')
    expect(list).toHaveLength(7)
    expect(list[0]!.date).toBe('2026-12-24')
    expect(list[0]!.time).toBe('18:20')
  })
})
