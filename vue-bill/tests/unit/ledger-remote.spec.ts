// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { SESSION_KEY } from '@/constants/ledger'
import { ApiError } from '@/lib/api'
import {
  createRecordRequest,
  deleteRecordRequest,
  fetchCategories,
  fetchHome,
  fetchRecord,
  fetchSettings,
  fetchStats,
  updateRecordRequest,
} from '@/lib/ledgerApi'
import { useAuthStore } from '@/stores/auth'
import { useRemoteLedgerStore } from '@/stores/ledgerRemote'
import type { ApiRecord, HomeData, RecordPayload, StatsData } from '@/types/api'
import type { Category, Settings } from '@/types/ledger'

vi.mock('@/lib/ledgerApi', () => ({
  fetchHome: vi.fn(),
  fetchStats: vi.fn(),
  fetchRecord: vi.fn(),
  createRecordRequest: vi.fn(),
  updateRecordRequest: vi.fn(),
  deleteRecordRequest: vi.fn(),
  fetchCategories: vi.fn(),
  fetchSettings: vi.fn(),
}))

const mockFetchHome = vi.mocked(fetchHome)
const mockFetchStats = vi.mocked(fetchStats)
const mockFetchRecord = vi.mocked(fetchRecord)
const mockCreate = vi.mocked(createRecordRequest)
const mockUpdate = vi.mocked(updateRecordRequest)
const mockDelete = vi.mocked(deleteRecordRequest)
const mockFetchCategories = vi.mocked(fetchCategories)
const mockFetchSettings = vi.mocked(fetchSettings)

const futureIso = (): string => new Date(Date.now() + 60 * 60 * 1000).toISOString()

const food: Category = {
  id: 'c_food',
  name: '餐饮',
  icon: '🍜',
  color: '#DB4241',
  order: 1,
  preset: true,
}
const transport: Category = {
  id: 'c_transport',
  name: '交通',
  icon: '🚌',
  color: '#288DD4',
  order: 2,
  preset: true,
}
const other: Category = {
  id: 'c_other',
  name: '其他',
  icon: '📦',
  color: '#8A9099',
  order: 3,
  preset: true,
}
const settings: Settings = { lastCategoryId: 'c_food', lastPayment: null, lastBackupAt: null }

function makeRecord(overrides: Partial<ApiRecord> = {}): ApiRecord {
  return {
    id: 'r_1',
    amount: 3200,
    categoryId: 'c_food',
    date: '2026-12-25',
    time: '12:30',
    note: '午餐',
    payment: null,
    createdAt: '2026-12-25T04:30:00.000Z',
    updatedAt: '2026-12-25T04:30:00.000Z',
    category: food,
    ...overrides,
  }
}

function makeHome(month = '2026-12', overrides: Partial<HomeData> = {}): HomeData {
  return {
    month,
    isCurrentMonth: true,
    summary: { totalCents: 3200, count: 1, todayTotalCents: 3200 },
    records: [makeRecord({ date: `${month}-25` })],
    categories: [food, transport, other],
    settings,
    ...overrides,
  }
}

function makeStats(month = '2026-12'): StatsData {
  return {
    month,
    isCurrentMonth: true,
    daysInMonth: 31,
    summary: {
      totalCents: 3200,
      count: 1,
      avgCents: 128,
      todayTotalCents: 3200,
      maxDay: { date: `${month}-25`, totalCents: 3200 },
    },
    categories: [{ category: food, totalCents: 3200, percentage: 100 }],
    dailyTrend: Array.from({ length: 31 }, (_, index) => ({
      day: index + 1,
      date: `${month}-${String(index + 1).padStart(2, '0')}`,
      totalCents: index === 24 ? 3200 : 0,
    })),
  }
}

function seedAuth(): void {
  window.sessionStorage.setItem(
    SESSION_KEY,
    JSON.stringify({
      token: 'jwt-token',
      expiresAt: futureIso(),
      user: { id: '1', account: 'demo' },
    }),
  )
}

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  setActivePinia(createPinia())
  vi.resetAllMocks()
  seedAuth()
})

describe('remote ledger store（后端账单与统计）', () => {
  it('loadHome 按月缓存，并同步分类与设置', async () => {
    mockFetchHome.mockResolvedValue(makeHome())
    const remote = useRemoteLedgerStore()

    const data = await remote.loadHome('2026-12')
    expect(mockFetchHome).toHaveBeenCalledWith('jwt-token', '2026-12')
    expect(data.month).toBe('2026-12')
    expect(remote.homes['2026-12']).toEqual(data)
    expect(remote.categories).toHaveLength(3)
    expect(remote.settings).toEqual(settings)
    expect(remote.referenceLoaded).toBe(true)

    await remote.loadHome('2026-12')
    expect(mockFetchHome).toHaveBeenCalledTimes(1)
  })

  it('ensureReferenceData 并发去重且只请求一次', async () => {
    mockFetchCategories.mockResolvedValue([food, other])
    mockFetchSettings.mockResolvedValue(settings)
    const remote = useRemoteLedgerStore()

    await Promise.all([remote.ensureReferenceData(), remote.ensureReferenceData()])
    expect(mockFetchCategories).toHaveBeenCalledTimes(1)
    expect(mockFetchSettings).toHaveBeenCalledTimes(1)
    expect(remote.categories.map((c) => c.id)).toEqual(['c_food', 'c_other'])

    await remote.ensureReferenceData()
    expect(mockFetchCategories).toHaveBeenCalledTimes(1)
  })

  it('loadStats 按月缓存统计结果', async () => {
    const stats = makeStats()
    mockFetchStats.mockResolvedValue(stats)
    const remote = useRemoteLedgerStore()

    const data = await remote.loadStats('2026-12')
    expect(mockFetchStats).toHaveBeenCalledWith('jwt-token', '2026-12')
    expect(data.summary.totalCents).toBe(3200)

    await remote.loadStats('2026-12')
    expect(mockFetchStats).toHaveBeenCalledTimes(1)
  })

  it('新增账单后更新上次分类、清空缓存并递增 dataVersion', async () => {
    mockFetchHome.mockResolvedValue(makeHome())
    mockFetchStats.mockResolvedValue(makeStats())
    const created = makeRecord({ id: 'r_new', amount: 500, categoryId: 'c_transport', category: transport })
    mockCreate.mockResolvedValue(created)
    const remote = useRemoteLedgerStore()

    await remote.loadHome('2026-12')
    await remote.loadStats('2026-12')
    const payload: RecordPayload = {
      amount: 500,
      categoryId: 'c_transport',
      date: '2026-12-25',
      note: '',
    }
    const result = await remote.createRecord(payload)

    expect(mockCreate).toHaveBeenCalledWith('jwt-token', payload)
    expect(result).toEqual(created)
    expect(remote.settings?.lastCategoryId).toBe('c_transport')
    expect(remote.homes).toEqual({})
    expect(remote.statsByMonth).toEqual({})
    expect(remote.dataVersion).toBe(1)
  })

  it('编辑与删除账单同样会清空缓存并递增 dataVersion', async () => {
    mockUpdate.mockResolvedValue(makeRecord({ amount: 9900 }))
    mockDelete.mockResolvedValue(undefined)
    const remote = useRemoteLedgerStore()
    const payload: RecordPayload = {
      amount: 9900,
      categoryId: 'c_food',
      date: '2026-12-25',
      note: '改',
    }

    await remote.updateRecord('r_1', payload)
    expect(mockUpdate).toHaveBeenCalledWith('jwt-token', 'r_1', payload)
    expect(remote.dataVersion).toBe(1)

    await remote.deleteRecord('r_1')
    expect(mockDelete).toHaveBeenCalledWith('jwt-token', 'r_1')
    expect(remote.dataVersion).toBe(2)
  })

  it('fetchRecordById 使用当前 token 请求单条账单', async () => {
    const record = makeRecord()
    mockFetchRecord.mockResolvedValue(record)
    const remote = useRemoteLedgerStore()

    expect(await remote.fetchRecordById('r_1')).toEqual(record)
    expect(mockFetchRecord).toHaveBeenCalledWith('jwt-token', 'r_1')
  })

  it('接口返回 401 时清除登录态', async () => {
    mockFetchHome.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', '登录已过期，请重新登录'))
    const remote = useRemoteLedgerStore()
    const auth = useAuthStore()

    await expect(remote.loadHome('2026-12')).rejects.toThrow('登录已过期')
    expect(auth.isLoggedIn).toBe(false)
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
    expect(remote.homes).toEqual({})
  })

  it('reset 清空所有缓存，并丢弃切换用户前仍在途的响应', async () => {
    mockFetchCategories.mockResolvedValue([food])
    mockFetchSettings.mockResolvedValue(settings)
    const remote = useRemoteLedgerStore()
    await remote.ensureReferenceData()

    let resolveHome!: (value: HomeData) => void
    mockFetchHome.mockReturnValue(
      new Promise<HomeData>((resolve) => {
        resolveHome = resolve
      }),
    )
    const pending = remote.loadHome('2026-12')

    remote.reset()
    expect(remote.categories).toEqual([])
    expect(remote.settings).toBeNull()
    expect(remote.referenceLoaded).toBe(false)
    expect(remote.dataVersion).toBe(0)

    resolveHome(makeHome())
    await pending
    expect(remote.homes).toEqual({})
  })
})
