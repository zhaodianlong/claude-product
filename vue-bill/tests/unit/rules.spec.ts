import { describe, expect, it } from 'vitest'
import { OTHER_COLOR, OTHER_ID, createEmptyData } from '@/constants/ledger'
import { buildBackup, checkBackup } from '@/lib/backup'
import {
  checkCategoryInput,
  checkRecordInput,
  getBackupReminder,
  validateData,
} from '@/lib/ledgerRules'
import type { BackupFile, LedgerRecord } from '@/types/ledger'

function record(partial: Partial<LedgerRecord> = {}): LedgerRecord {
  return {
    id: 'r_valid1',
    amount: 3200,
    categoryId: 'c_food',
    date: '2026-12-24',
    time: '12:30',
    note: '午餐',
    createdAt: '2026-12-24T04:30:00.000Z',
    updatedAt: '2026-12-24T04:30:00.000Z',
    ...partial,
  }
}

function validBackup(): BackupFile {
  const data = createEmptyData()
  data.records = [record()]
  data.categories = data.categories.map((c) =>
    c.id === 'c_other' ? { ...c, color: '#DB4241' } : c,
  )
  data.categories = [...data.categories].reverse()
  return buildBackup(data, new Date('2026-12-24T02:30:00.000Z'))
}

describe('validateData', () => {
  it('accepts empty data and returns preset categories', () => {
    const result = validateData(createEmptyData())
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.categories).toHaveLength(14)
    expect(result.data.categories[0]!.id).toBe('c_food')
    expect(result.data.categories[13]!.id).toBe(OTHER_ID)
    expect(result.data.settings.lastCategoryId).toBe('c_food')
  })

  it('rejects non-objects and bad schema versions', () => {
    expect(validateData(null).ok).toBe(false)
    expect(validateData([]).ok).toBe(false)
    expect(validateData({ ...createEmptyData(), schemaVersion: 2 }).ok).toBe(false)
    expect(validateData({ schemaVersion: 1 }).ok).toBe(false)
  })

  it('normalizes category order, other color and preset flags', () => {
    const data = createEmptyData()
    data.records = [record()]
    data.categories = data.categories
      .map((c) => ({ ...c, color: c.id === OTHER_ID ? '#DB4241' : c.color }))
      .reverse()
    const shuffled = data.categories.map((c, index) => ({ ...c, order: 100 - index }))
    const result = validateData({ ...data, categories: shuffled })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const ids = result.data.categories.map((c) => c.id)
    expect(ids[ids.length - 1]).toBe(OTHER_ID)
    expect(result.data.categories[ids.length - 1]!.color).toBe(OTHER_COLOR)
    expect(result.data.categories.map((c) => c.order)).toEqual(
      Array.from({ length: 14 }, (_, i) => i + 1),
    )
  })

  it('rejects invalid record fields', () => {
    const base = { ...createEmptyData(), records: [record()] }
    expect(validateData({ ...base, records: [record({ amount: 0 })] }).ok).toBe(false)
    expect(validateData({ ...base, records: [record({ amount: 12.5 })] }).ok).toBe(false)
    expect(validateData({ ...base, records: [record({ amount: 100000000 })] }).ok).toBe(false)
    expect(validateData({ ...base, records: [record({ categoryId: 'c_missing' })] }).ok).toBe(false)
    expect(validateData({ ...base, records: [record({ date: '2026-02-30' })] }).ok).toBe(false)
    expect(validateData({ ...base, records: [record({ date: '1999-12-31' })] }).ok).toBe(false)
    expect(validateData({ ...base, records: [record({ time: '25:00' })] }).ok).toBe(false)
    expect(validateData({ ...base, records: [record({ note: '字'.repeat(101) })] }).ok).toBe(false)
    expect(validateData({ ...base, records: [record(), record()] }).ok).toBe(false)
  })

  it('rejects duplicate or invalid categories', () => {
    const data = createEmptyData()
    const dup = { ...data.categories[0]!, id: 'c_dup', name: '餐饮', order: 99 }
    const result = validateData({ ...data, categories: [...data.categories, dup] })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.join('')).toContain('分类名称重复')

    const badColor = data.categories.map((c, i) => (i === 0 ? { ...c, color: '#123456' } : c))
    expect(validateData({ ...data, categories: badColor }).ok).toBe(false)

    const tooMany = Array.from({ length: 31 }, (_, i) => ({
      id: `c_x${i}`,
      name: `类${i}`,
      icon: '📦',
      color: '#DB4241',
      order: i + 1,
      preset: false,
    }))
    expect(validateData({ ...data, categories: tooMany }).ok).toBe(false)

    // 30 个分类且缺少「其他」：自动补齐后会超过 30 个，同样拒绝
    const thirtyWithoutOther = tooMany.slice(0, 30)
    expect(validateData({ ...data, categories: thirtyWithoutOther }).ok).toBe(false)
  })

  it('auto-adds the fallback "其他" category when missing', () => {
    const data = createEmptyData()
    const result = validateData({
      ...data,
      records: [record()],
      categories: data.categories.filter((c) => c.id !== OTHER_ID),
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const other = result.data.categories.find((c) => c.id === OTHER_ID)
    expect(other).toMatchObject({ name: '其他', icon: '📦', color: OTHER_COLOR, order: 14, preset: true })
  })

  it('falls back to "其他" for an invalid last category and normalizes settings', () => {
    const data = createEmptyData()
    const result = validateData({
      ...data,
      settings: { lastCategoryId: 'c_gone', lastPayment: 'paypal', lastBackupAt: 'bad' },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.settings).toEqual({
      lastCategoryId: OTHER_ID,
      lastPayment: null,
      lastBackupAt: null,
    })
  })
})

describe('input checks', () => {
  const categories = createEmptyData().categories

  it('validates record input including future dates', () => {
    const input = { amount: 3200, categoryId: 'c_food', date: '2026-12-24', note: ' 午餐 ' }
    expect(checkRecordInput(input, categories, '2026-12-24')).toBeNull()
    expect(checkRecordInput({ ...input, date: '2026-12-25' }, categories, '2026-12-24')).toBe(
      '日期不能晚于今天',
    )
    expect(
      checkRecordInput({ ...input, date: '2026-12-25' }, categories, '2026-12-24', '2026-12-25'),
    ).toBeNull()
    expect(checkRecordInput({ ...input, amount: 0 }, categories, '2026-12-24')).toBeTruthy()
    expect(checkRecordInput({ ...input, categoryId: 'c_x' }, categories, '2026-12-24')).toBe(
      '请选择分类',
    )
    expect(checkRecordInput({ ...input, date: '2000-01-01' }, categories, '2026-12-24')).toBeNull()
    expect(checkRecordInput({ ...input, date: '1999-12-31' }, categories, '2026-12-24')).toBeTruthy()
    expect(checkRecordInput({ ...input, note: 'a'.repeat(101) }, categories, '2026-12-24')).toContain(
      '100',
    )
  })

  it('validates category input with duplicate names and whitelists', () => {
    expect(checkCategoryInput({ name: '奶茶', icon: '☕', color: '#DB4241' }, categories, null)).toBeNull()
    expect(checkCategoryInput({ name: '  ', icon: '☕', color: '#DB4241' }, categories, null)).toContain(
      '1 到 6',
    )
    expect(checkCategoryInput({ name: '一二三四五六七', icon: '☕', color: '#DB4241' }, categories, null)).toContain(
      '1 到 6',
    )
    expect(checkCategoryInput({ name: '餐饮', icon: '☕', color: '#DB4241' }, categories, null)).toBe(
      '分类名称已存在',
    )
    // 编辑自身时允许保留原名
    expect(
      checkCategoryInput({ name: '餐饮', icon: '🍜', color: '#DB4241' }, categories, 'c_food'),
    ).toBeNull()
    expect(checkCategoryInput({ name: '奶茶', icon: '🪴', color: '#DB4241' }, categories, null)).toBe(
      '请选择图标',
    )
    expect(checkCategoryInput({ name: '奶茶', icon: '☕', color: '#123456' }, categories, null)).toBe(
      '请选择颜色',
    )
  })
})

describe('backup', () => {
  it('builds a versioned backup without mutating the data', () => {
    const data = createEmptyData()
    data.records = [record()]
    const backup = buildBackup(data, new Date('2026-12-24T02:30:00.000Z'))
    expect(backup.app).toBe('ledger')
    expect(backup.schemaVersion).toBe(1)
    expect(backup.exportedAt).toBe('2026-12-24T02:30:00.000Z')
    expect(backup.records).toHaveLength(1)
    backup.records[0]!.amount = 999
    expect(data.records[0]!.amount).toBe(3200)
  })

  it('accepts a valid backup and reports preview info', () => {
    const result = checkBackup(validBackup())
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.info).toEqual({
      exportedAt: '2026-12-24T02:30:00.000Z',
      records: 1,
      categories: 14,
      total: 3200,
    })
    expect(result.data.categories[result.data.categories.length - 1]!.id).toBe(OTHER_ID)
    expect(result.data.categories[result.data.categories.length - 1]!.color).toBe(OTHER_COLOR)
  })

  it('rejects wrong files, wrong versions and broken fields with reasons', () => {
    expect(checkBackup(null)).toMatchObject({ ok: false, errors: ['这不是有效的备份文件'] })
    expect(checkBackup({ ...validBackup(), app: 'other' })).toMatchObject({ ok: false })
    expect(checkBackup({ ...validBackup(), schemaVersion: 2 }).ok).toBe(false)

    const badRecord = validBackup()
    badRecord.records[0]!.amount = -1
    const result = checkBackup(badRecord)
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors[0]).toContain('第 1 笔账单')
      expect(result.errors[0]).toContain('金额不合法')
    }
  })

  it('keeps unknown exportedAt as null but still accepts the backup', () => {
    const backup = validBackup() as unknown as Record<string, unknown>
    backup.exportedAt = 'not-a-date'
    const result = checkBackup(backup)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.info.exportedAt).toBeNull()
  })
})

describe('backup reminder', () => {
  const now = Date.parse('2026-12-24T12:00:00.000Z')

  function withRecords(count: number): ReturnType<typeof createEmptyData> {
    const data = createEmptyData()
    data.records = Array.from({ length: count }, (_, i) => record({ id: `r_${i}` }))
    return data
  }

  it('reminds after 20 records when never backed up', () => {
    expect(getBackupReminder(withRecords(19), now)).toBeNull()
    expect(getBackupReminder(withRecords(20), now)).toEqual({ never: true, days: 0 })
  })

  it('reminds after more than 30 days since the last backup', () => {
    const data = withRecords(1)
    data.settings.lastBackupAt = new Date(now - 30 * 86400000).toISOString()
    expect(getBackupReminder(data, now)).toBeNull()
    data.settings.lastBackupAt = new Date(now - 31 * 86400000).toISOString()
    expect(getBackupReminder(data, now)).toEqual({ never: false, days: 31 })
  })

  it('hides the reminder after backing up an empty or small dataset recently', () => {
    const data = withRecords(3)
    data.settings.lastBackupAt = new Date(now - 2 * 86400000).toISOString()
    expect(getBackupReminder(data, now)).toBeNull()
  })
})
