import { ref } from 'vue'
import { defineStore } from 'pinia'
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
import type { Category, Settings } from '@/types/ledger'
import type { ApiRecord, HomeData, RecordPayload, StatsData } from '@/types/api'
import { useAuthStore } from './auth'

interface ReferenceData {
  categories: Category[]
  settings: Settings
}

/**
 * 后端账单 / 统计数据的唯一来源（首页、统计页、记一笔弹层共用）。
 * 按月份缓存首页与统计数据；任何账单写操作都会清空缓存并递增 dataVersion，
 * 页面监听 dataVersion 后重新拉取。
 */
export const useRemoteLedgerStore = defineStore('ledgerRemote', () => {
  const auth = useAuthStore()

  const homes = ref<Record<string, HomeData>>({})
  const statsByMonth = ref<Record<string, StatsData>>({})
  const categories = ref<Category[]>([])
  const settings = ref<Settings | null>(null)
  const referenceLoaded = ref(false)
  const dataVersion = ref(0)
  const highlightedRecordId = ref<string | null>(null)

  let highlightTimer: ReturnType<typeof setTimeout> | null = null
  let referencePromise: Promise<void> | null = null
  // 退出登录 / 切换用户时递增，丢弃旧用户仍在途的请求结果
  let generation = 0

  function requireToken(): string {
    if (!auth.token) throw new ApiError(401, 'UNAUTHORIZED', '请先登录')
    return auth.token
  }

  function handleAuthError(error: unknown): void {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      if (auth.isLoggedIn) auth.logout()
    }
  }

  async function call<T>(work: (token: string) => Promise<T>): Promise<T> {
    try {
      return await work(requireToken())
    } catch (error) {
      handleAuthError(error)
      throw error
    }
  }

  function applyReference(data: ReferenceData): void {
    categories.value = data.categories
    settings.value = data.settings
    referenceLoaded.value = true
  }

  async function loadHome(month: string, options: { force?: boolean } = {}): Promise<HomeData> {
    const cached = homes.value[month]
    if (!options.force && cached) return cached

    const gen = generation
    const data = await call((token) => fetchHome(token, month))
    if (gen === generation) {
      homes.value = { ...homes.value, [month]: data }
      applyReference(data)
    }
    return data
  }

  async function loadStats(month: string, options: { force?: boolean } = {}): Promise<StatsData> {
    const cached = statsByMonth.value[month]
    if (!options.force && cached) return cached

    const gen = generation
    const data = await call((token) => fetchStats(token, month))
    if (gen === generation) {
      statsByMonth.value = { ...statsByMonth.value, [month]: data }
    }
    return data
  }

  /** 分类与设置：首页数据里已包含；从其他页面直接打开记一笔时按需加载 */
  async function ensureReferenceData(): Promise<void> {
    if (referenceLoaded.value) return
    if (referencePromise) return referencePromise

    const gen = generation
    const promise = (async () => {
      const [categoryList, currentSettings] = await call((token) =>
        Promise.all([fetchCategories(token), fetchSettings(token)]),
      )
      if (gen === generation) {
        applyReference({ categories: categoryList, settings: currentSettings })
      }
    })()
    referencePromise = promise
    try {
      await promise
    } finally {
      if (referencePromise === promise) referencePromise = null
    }
  }

  function fetchRecordById(id: string): Promise<ApiRecord> {
    return call((token) => fetchRecord(token, id))
  }

  function invalidate(): void {
    homes.value = {}
    statsByMonth.value = {}
    dataVersion.value += 1
  }

  async function createRecord(payload: RecordPayload): Promise<ApiRecord> {
    const record = await call((token) => createRecordRequest(token, payload))
    if (settings.value) {
      settings.value = { ...settings.value, lastCategoryId: payload.categoryId }
    }
    invalidate()
    return record
  }

  async function updateRecord(id: string, payload: RecordPayload): Promise<ApiRecord> {
    const record = await call((token) => updateRecordRequest(token, id, payload))
    if (settings.value) {
      settings.value = { ...settings.value, lastCategoryId: payload.categoryId }
    }
    invalidate()
    return record
  }

  async function deleteRecord(id: string): Promise<void> {
    await call((token) => deleteRecordRequest(token, id))
    invalidate()
  }

  function flashRecord(id: string): void {
    if (highlightTimer) clearTimeout(highlightTimer)
    highlightedRecordId.value = id
    highlightTimer = setTimeout(() => {
      highlightedRecordId.value = null
      highlightTimer = null
    }, 1500)
  }

  function reset(): void {
    generation += 1
    homes.value = {}
    statsByMonth.value = {}
    categories.value = []
    settings.value = null
    referenceLoaded.value = false
    referencePromise = null
    dataVersion.value = 0
    highlightedRecordId.value = null
    if (highlightTimer) {
      clearTimeout(highlightTimer)
      highlightTimer = null
    }
  }

  return {
    homes,
    statsByMonth,
    categories,
    settings,
    referenceLoaded,
    dataVersion,
    highlightedRecordId,
    loadHome,
    loadStats,
    ensureReferenceData,
    fetchRecordById,
    createRecord,
    updateRecord,
    deleteRecord,
    flashRecord,
    reset,
  }
})
