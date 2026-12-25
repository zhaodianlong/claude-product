// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  CORRUPT_PREFIX,
  EMOJIS,
  PALETTE,
  STORAGE_KEY,
  createEmptyData,
} from '@/constants/ledger'
import { todayStr } from '@/lib/date'
import { buildBackup } from '@/lib/backup'
import { validateData } from '@/lib/ledgerRules'
import { useLedgerStore } from '@/stores/ledger'

function freshStore() {
  setActivePinia(createPinia())
  return useLedgerStore()
}

function recordInput(overrides: Partial<{ amount: number; categoryId: string; date: string; note: string }> = {}) {
  return {
    amount: 3200,
    categoryId: 'c_food',
    date: todayStr(),
    note: '午餐',
    ...overrides,
  }
}

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ledger store initialization', () => {
  it('starts empty with the 14 preset categories', () => {
    const store = freshStore()
    expect(store.storageAvailable).toBe(true)
    expect(store.corrupt).toBe(false)
    expect(store.recordCount).toBe(0)
    expect(store.categories).toHaveLength(14)
    expect(store.data.settings.lastCategoryId).toBe('c_food')
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('preserves corrupt raw data under a backup key and starts empty', () => {
    window.localStorage.setItem(STORAGE_KEY, '{not-json')
    const store = freshStore()
    expect(store.corrupt).toBe(true)
    expect(store.recordCount).toBe(0)
    const corruptKeys: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key?.startsWith(CORRUPT_PREFIX)) corruptKeys.push(key)
    }
    expect(corruptKeys).toHaveLength(1)
    expect(window.localStorage.getItem(corruptKeys[0]!)).toBe('{not-json')
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('{not-json')
    store.dismissCorrupt()
    expect(store.corruptDismissed).toBe(true)
  })

  it('keeps working in memory when localStorage is unavailable', () => {
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const store = freshStore()
    expect(store.storageAvailable).toBe(false)
    const result = store.addRecord(recordInput())
    expect(result.ok).toBe(true)
    expect(store.recordCount).toBe(1)
  })
})

describe('records', () => {
  it('adds a record, persists it and restores it in a new session', () => {
    const store = freshStore()
    const result = store.addRecord(recordInput({ amount: 3250, note: '  牛肉面  ' }))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.id).toMatch(/^r_/)
    expect(result.value.amount).toBe(3250)
    expect(result.value.note).toBe('牛肉面')
    expect(result.value.time).toMatch(/^\d{2}:\d{2}$/)
    expect(store.data.settings.lastCategoryId).toBe('c_food')
    expect(store.recordCount).toBe(1)

    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')
    expect(raw.records).toHaveLength(1)
    expect(raw.records[0].amount).toBe(3250)

    const reloaded = freshStore()
    expect(reloaded.recordCount).toBe(1)
    expect(reloaded.data.records[0]!.note).toBe('牛肉面')
  })

  it('rejects invalid input without changing data or storage', () => {
    const store = freshStore()
    expect(store.addRecord(recordInput({ amount: 0 })).ok).toBe(false)
    expect(store.addRecord(recordInput({ categoryId: 'c_missing' })).ok).toBe(false)
    expect(store.addRecord(recordInput({ date: '2999-01-01' })).ok).toBe(false)
    expect(store.recordCount).toBe(0)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('updates a record while preserving its time and created timestamp', () => {
    const store = freshStore()
    const added = store.addRecord(recordInput())
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const before = store.data.records[0]!
    const result = store.updateRecord(before.id, {
      amount: 9900,
      categoryId: 'c_transport',
      date: todayStr(),
      note: '打车',
    })
    expect(result.ok).toBe(true)
    const after = store.data.records[0]!
    expect(after.amount).toBe(9900)
    expect(after.categoryId).toBe('c_transport')
    expect(after.note).toBe('打车')
    expect(after.time).toBe(before.time)
    expect(after.createdAt).toBe(before.createdAt)
    expect(after.updatedAt >= before.updatedAt).toBe(true)
    expect(store.data.settings.lastCategoryId).toBe('c_transport')
  })

  it('deletes records and reports missing ids', () => {
    const store = freshStore()
    const added = store.addRecord(recordInput())
    if (!added.ok) throw new Error('add failed')
    const id = added.value.id
    expect(store.deleteRecord(id).ok).toBe(true)
    expect(store.recordCount).toBe(0)
    expect(store.deleteRecord(id).ok).toBe(false)
  })

  it('does not mutate state or storage when a write fails', () => {
    const store = freshStore()
    const added = store.addRecord(recordInput())
    expect(added.ok).toBe(true)
    const before = JSON.stringify(store.data)

    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError')
    })
    const failed = store.addRecord(recordInput({ amount: 500 }))
    expect(failed.ok).toBe(false)
    if (!failed.ok) {
      expect(failed.saveError).toBe('quota')
      expect(failed.error).toContain('存储空间不足')
    }
    expect(JSON.stringify(store.data)).toBe(before)
    expect(store.saveError).toBe('quota')
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')
    expect(raw.records).toHaveLength(1)
  })
})

describe('categories', () => {
  it('adds a category before "其他" with a non-preset flag', () => {
    const store = freshStore()
    const result = store.addCategory({ name: '奶茶', icon: '☕', color: PALETTE[3]!.color })
    expect(result.ok).toBe(true)
    const names = store.categories.map((c) => c.name)
    expect(names[names.length - 2]).toBe('奶茶')
    expect(names[names.length - 1]).toBe('其他')
    expect(store.categories).toHaveLength(15)
    expect(store.categories.find((c) => c.name === '奶茶')!.preset).toBe(false)
    expect(store.categories.map((c) => c.order)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1))
  })

  it('rejects duplicate/empty names and invalid icon or color', () => {
    const store = freshStore()
    expect(store.addCategory({ name: '餐饮', icon: '☕', color: PALETTE[0]!.color }).ok).toBe(false)
    expect(store.addCategory({ name: '', icon: '☕', color: PALETTE[0]!.color }).ok).toBe(false)
    expect(store.addCategory({ name: '奶茶', icon: 'x', color: PALETTE[0]!.color }).ok).toBe(false)
    expect(store.addCategory({ name: '奶茶', icon: '☕', color: '#000000' }).ok).toBe(false)
    expect(store.categories).toHaveLength(14)
  })

  it('updates a category and protects "其他"', () => {
    const store = freshStore()
    const result = store.updateCategory('c_food', {
      name: '吃喝',
      icon: '☕',
      color: PALETTE[1]!.color,
    })
    expect(result.ok).toBe(true)
    expect(store.categoryById('c_food')).toMatchObject({ name: '吃喝', icon: '☕', color: PALETTE[1]!.color })
    expect(store.updateCategory('c_other', { name: '别的', icon: '☕', color: PALETTE[0]!.color })).toMatchObject({
      ok: false,
      error: expect.stringContaining('不能修改'),
    })
    expect(store.updateCategory('c_missing', { name: 'x', icon: '☕', color: PALETTE[0]!.color }).ok).toBe(false)
  })

  it('moves categories within the sortable range and keeps "其他" last', () => {
    const store = freshStore()
    expect(store.moveCategory('c_grocery', -1).ok).toBe(true)
    expect(store.categories.map((c) => c.id).slice(0, 2)).toEqual(['c_grocery', 'c_food'])
    expect(store.moveCategory('c_grocery', -1).ok).toBe(false)
    expect(store.moveCategory('c_food', -1).ok).toBe(true)
    expect(store.categories.map((c) => c.id).slice(0, 2)).toEqual(['c_food', 'c_grocery'])
    expect(store.moveCategory('c_other', -1)).toMatchObject({ ok: false })
    expect(store.categories[store.categories.length - 1]!.id).toBe('c_other')
    const lastSortable = store.categories[store.categories.length - 2]!
    expect(store.moveCategory(lastSortable.id, 1).ok).toBe(false)
    expect(store.categories[store.categories.length - 1]!.id).toBe('c_other')
  })

  it('deletes a category and moves its records and last-category pointer to "其他"', () => {
    const store = freshStore()
    store.addRecord(recordInput({ categoryId: 'c_food' }))
    store.addRecord(recordInput({ categoryId: 'c_food' }))
    store.addRecord(recordInput({ categoryId: 'c_transport' }))
    expect(store.data.settings.lastCategoryId).toBe('c_transport')

    const result = store.deleteCategory('c_food')
    expect(result).toMatchObject({ ok: true, value: { moved: 2 } })
    expect(store.data.records.filter((r) => r.categoryId === 'c_other')).toHaveLength(2)
    expect(store.categoryById('c_food')).toBeUndefined()
    expect(store.deleteCategory('c_other').ok).toBe(false)

    store.updateCategory('c_medical', { name: '看病', icon: '💊', color: PALETTE[0]!.color })
    store.addRecord(recordInput({ categoryId: 'c_medical' }))
    expect(store.data.settings.lastCategoryId).toBe('c_medical')
    store.deleteCategory('c_medical')
    expect(store.data.settings.lastCategoryId).toBe('c_other')
  })

  it('enforces the 30-category limit', () => {
    const store = freshStore()
    for (let i = 0; i < 16; i++) {
      const result = store.addCategory({
        name: `类${i}`,
        icon: EMOJIS[i % EMOJIS.length]!,
        color: PALETTE[i % PALETTE.length]!.color,
      })
      expect(result.ok).toBe(true)
    }
    expect(store.categories).toHaveLength(30)
    const extra = store.addCategory({ name: '多了', icon: '☕', color: PALETTE[0]!.color })
    expect(extra.ok).toBe(false)
    if (!extra.ok) expect(extra.error).toContain('30')
    expect(store.categories).toHaveLength(30)
  })
})

describe('backup and restore via store', () => {
  it('marks the backup time and clears the reminder', () => {
    const store = freshStore()
    for (let i = 0; i < 20; i++) store.addRecord(recordInput())
    expect(store.backupReminder).toEqual({ never: true, days: 0 })
    const at = new Date().toISOString()
    expect(store.markBackedUp(at).ok).toBe(true)
    expect(store.lastBackupAt).toBe(at)
    expect(store.backupReminder).toBeNull()
  })

  it('replaces all data with a validated backup atomically', () => {
    const store = freshStore()
    store.addRecord(recordInput())
    const backupData = createEmptyData()
    backupData.records = [
      {
        id: 'r_backup',
        amount: 12345,
        categoryId: 'c_study',
        date: '2026-11-15',
        time: '09:00',
        note: '买书',
        createdAt: '2026-11-15T01:00:00.000Z',
        updatedAt: '2026-11-15T01:00:00.000Z',
      },
    ]
    backupData.categories.push({
      id: 'c_new',
      name: '奶茶',
      icon: '☕',
      color: PALETTE[2]!.color,
      order: 14,
      preset: false,
    })
    const checked = validateData(backupData)
    expect(checked.ok).toBe(true)
    if (!checked.ok) return

    const result = store.restoreValidated(checked.data)
    expect(result.ok).toBe(true)
    expect(store.recordCount).toBe(1)
    expect(store.data.records[0]!.note).toBe('买书')
    expect(store.categoryById('c_new')).toBeDefined()
    expect(store.categories[store.categories.length - 1]!.id).toBe('c_other')

    const reloaded = freshStore()
    expect(reloaded.data.records[0]!.note).toBe('买书')
  })

  it('does not change data when restoring fails to write', () => {
    const store = freshStore()
    store.addRecord(recordInput())
    const before = JSON.stringify(store.data)
    const backup = buildBackup(store.data)
    const checked = validateData(backup)
    if (!checked.ok) throw new Error('invalid seed')
    checked.data.records = []
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError')
    })
    const result = store.restoreValidated(checked.data)
    expect(result.ok).toBe(false)
    expect(JSON.stringify(store.data)).toBe(before)
  })
})
