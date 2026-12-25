import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  CORRUPT_PREFIX,
  MAX_CATEGORIES,
  MAX_RECORDS,
  OTHER_ID,
  STORAGE_KEY,
} from '@/constants/ledger'
import type {
  Category,
  CategoryInput,
  LedgerData,
  LedgerRecord,
  RecordInput,
  SaveError,
} from '@/types/ledger'
import { timeNow, todayStr } from '@/lib/date'
import {
  checkCategoryInput,
  checkRecordInput,
  createDefaultData,
  getBackupReminder,
  reindex,
  validateData,
} from '@/lib/ledgerRules'
import { detectLocalStorage, isQuotaError } from '@/lib/storage'
import { uid } from '@/lib/util'

export type ActionResult<T = undefined> =
  | { ok: true; value: T }
  | { ok: false; error: string; saveError?: SaveError }

function cloneData(data: LedgerData): LedgerData {
  return JSON.parse(JSON.stringify(data)) as LedgerData
}

export const useLedgerStore = defineStore('ledger', () => {
  const data = ref<LedgerData>(createDefaultData())
  const storageAvailable = ref(true)
  const corrupt = ref(false)
  const corruptDismissed = ref(false)
  const saveError = ref<SaveError | null>(null)
  const highlightedRecordId = ref<string | null>(null)

  let storage: Storage | null = null
  let highlightTimer: ReturnType<typeof setTimeout> | null = null

  const categories = computed(() =>
    [...data.value.categories].sort((a, b) => a.order - b.order),
  )
  const recordCount = computed(() => data.value.records.length)
  const lastBackupAt = computed(() => data.value.settings.lastBackupAt)
  const backupReminder = computed(() => getBackupReminder(data.value))

  function categoryById(id: string): Category | undefined {
    return data.value.categories.find((c) => c.id === id)
  }

  function countRecordsOf(categoryId: string): number {
    return data.value.records.reduce(
      (count, r) => count + (r.categoryId === categoryId ? 1 : 0),
      0,
    )
  }

  function init(): void {
    storage = detectLocalStorage()
    storageAvailable.value = storage !== null
    corrupt.value = false
    corruptDismissed.value = false
    saveError.value = null

    if (!storage) {
      data.value = createDefaultData()
      return
    }

    let raw: string | null = null
    try {
      raw = storage.getItem(STORAGE_KEY)
    } catch {
      storage = null
      storageAvailable.value = false
      data.value = createDefaultData()
      return
    }

    if (raw === null) {
      data.value = createDefaultData()
      return
    }

    let parsed: unknown = null
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = null
    }
    const result = validateData(parsed)
    if (!result.ok) {
      // 不覆盖原数据：另存一份后以空数据启动
      corrupt.value = true
      try {
        storage.setItem(`${CORRUPT_PREFIX}${Date.now()}`, raw)
      } catch {
        /* 空间不足时忽略另存失败 */
      }
      data.value = createDefaultData()
      return
    }
    data.value = result.data
  }

  function writeData(next: LedgerData): ActionResult<undefined> {
    if (!storageAvailable.value || !storage) {
      saveError.value = null
      return { ok: true, value: undefined }
    }
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(next))
      saveError.value = null
      return { ok: true, value: undefined }
    } catch (error) {
      const reason: SaveError = isQuotaError(error) ? 'quota' : 'unknown'
      saveError.value = reason
      return {
        ok: false,
        error: reason === 'quota' ? '保存失败，存储空间不足' : '保存失败，请重试',
        saveError: reason,
      }
    }
  }

  /** 所有写操作的唯一入口：先在副本上修改并校验，写入成功后才替换内存数据 */
  function commit<T>(mutator: (draft: LedgerData) => T): ActionResult<T> {
    const draft = cloneData(data.value)
    let value: T
    try {
      value = mutator(draft)
    } catch {
      return { ok: false, error: '操作失败，请重试' }
    }
    const checked = validateData(draft)
    if (!checked.ok) {
      return { ok: false, error: checked.errors[0] ?? '数据校验失败' }
    }
    const written = writeData(checked.data)
    if (!written.ok) return written
    data.value = checked.data
    return { ok: true, value }
  }

  function addRecord(input: RecordInput): ActionResult<LedgerRecord> {
    const error = checkRecordInput(input, data.value.categories, todayStr())
    if (error) return { ok: false, error }
    if (data.value.records.length >= MAX_RECORDS) {
      return {
        ok: false,
        error: `账单已达 ${MAX_RECORDS.toLocaleString('en-US')} 笔上限，请先导出备份`,
      }
    }
    return commit((draft) => {
      const now = new Date().toISOString()
      const record: LedgerRecord = {
        id: uid('r_'),
        amount: input.amount,
        categoryId: input.categoryId,
        date: input.date,
        time: timeNow(),
        note: String(input.note ?? '').trim(),
        payment: null,
        createdAt: now,
        updatedAt: now,
      }
      draft.records.push(record)
      draft.settings.lastCategoryId = input.categoryId
      return record
    })
  }

  function updateRecord(id: string, input: RecordInput): ActionResult<LedgerRecord> {
    const existing = data.value.records.find((r) => r.id === id)
    if (!existing) return { ok: false, error: '这笔账单已不存在' }
    const error = checkRecordInput(input, data.value.categories, todayStr(), existing.date)
    if (error) return { ok: false, error }
    return commit((draft) => {
      const record = draft.records.find((r) => r.id === id)
      if (!record) throw new Error('record missing')
      record.amount = input.amount
      record.categoryId = input.categoryId
      record.date = input.date
      record.note = String(input.note ?? '').trim()
      record.updatedAt = new Date().toISOString()
      draft.settings.lastCategoryId = input.categoryId
      return record
    })
  }

  function deleteRecord(id: string): ActionResult<undefined> {
    if (!data.value.records.some((r) => r.id === id)) {
      return { ok: false, error: '这笔账单已不存在' }
    }
    return commit((draft) => {
      draft.records = draft.records.filter((r) => r.id !== id)
      return undefined
    })
  }

  function addCategory(input: CategoryInput): ActionResult<Category> {
    const error = checkCategoryInput(input, data.value.categories, null)
    if (error) return { ok: false, error }
    if (data.value.categories.length >= MAX_CATEGORIES) {
      return { ok: false, error: `分类最多 ${MAX_CATEGORIES} 个` }
    }
    return commit((draft) => {
      const order = draft.categories.reduce((max, c) => Math.max(max, c.order), 0) + 1
      const category: Category = {
        id: uid('c_'),
        name: input.name.trim(),
        icon: input.icon,
        color: input.color,
        order,
        preset: false,
      }
      draft.categories.push(category)
      reindex(draft)
      return category
    })
  }

  function updateCategory(id: string, input: CategoryInput): ActionResult<Category> {
    if (id === OTHER_ID) return { ok: false, error: '「其他」是兜底分类，不能修改' }
    if (!data.value.categories.some((c) => c.id === id)) {
      return { ok: false, error: '分类已不存在' }
    }
    const error = checkCategoryInput(input, data.value.categories, id)
    if (error) return { ok: false, error }
    return commit((draft) => {
      const category = draft.categories.find((c) => c.id === id)
      if (!category) throw new Error('category missing')
      category.name = input.name.trim()
      category.icon = input.icon
      category.color = input.color
      return category
    })
  }

  function deleteCategory(id: string): ActionResult<{ moved: number }> {
    if (id === OTHER_ID) return { ok: false, error: '「其他」不能删除' }
    if (!data.value.categories.some((c) => c.id === id)) {
      return { ok: false, error: '分类已不存在' }
    }
    return commit((draft) => {
      let moved = 0
      for (const record of draft.records) {
        if (record.categoryId === id) {
          record.categoryId = OTHER_ID
          moved++
        }
      }
      draft.categories = draft.categories.filter((c) => c.id !== id)
      if (draft.settings.lastCategoryId === id) draft.settings.lastCategoryId = OTHER_ID
      reindex(draft)
      return { moved }
    })
  }

  function moveCategory(id: string, direction: -1 | 1): ActionResult<undefined> {
    if (id === OTHER_ID) return { ok: false, error: '「其他」固定排在最后' }
    const sortable = [...data.value.categories]
      .filter((c) => c.id !== OTHER_ID)
      .sort((a, b) => a.order - b.order)
    const index = sortable.findIndex((c) => c.id === id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= sortable.length) {
      return { ok: false, error: '已经到头了' }
    }
    return commit((draft) => {
      const a = draft.categories.find((c) => c.id === sortable[index]!.id)
      const b = draft.categories.find((c) => c.id === sortable[target]!.id)
      if (!a || !b) throw new Error('category missing')
      const temp = a.order
      a.order = b.order
      b.order = temp
      reindex(draft)
      return undefined
    })
  }

  function flashRecord(id: string): void {
    if (highlightTimer) clearTimeout(highlightTimer)
    highlightedRecordId.value = id
    highlightTimer = setTimeout(() => {
      highlightedRecordId.value = null
      highlightTimer = null
    }, 1500)
  }

  function markBackedUp(at: string = new Date().toISOString()): ActionResult<undefined> {
    return commit((draft) => {
      draft.settings.lastBackupAt = at
      return undefined
    })
  }

  /** 恢复已通过校验的备份数据，一次性覆盖当前数据 */
  function restoreValidated(backupData: LedgerData): ActionResult<undefined> {
    const checked = validateData(cloneData(backupData))
    if (!checked.ok) {
      return { ok: false, error: checked.errors[0] ?? '备份数据不合法' }
    }
    const written = writeData(checked.data)
    if (!written.ok) return { ok: false, error: '保存失败，当前数据没有改动', saveError: written.saveError }
    data.value = checked.data
    highlightedRecordId.value = null
    return { ok: true, value: undefined }
  }

  function dismissCorrupt(): void {
    corruptDismissed.value = true
  }

  init()

  return {
    data,
    storageAvailable,
    corrupt,
    corruptDismissed,
    saveError,
    highlightedRecordId,
    categories,
    recordCount,
    lastBackupAt,
    backupReminder,
    categoryById,
    countRecordsOf,
    init,
    addRecord,
    updateRecord,
    deleteRecord,
    addCategory,
    updateCategory,
    deleteCategory,
    moveCategory,
    flashRecord,
    markBackedUp,
    restoreValidated,
    dismissCorrupt,
  }
})
