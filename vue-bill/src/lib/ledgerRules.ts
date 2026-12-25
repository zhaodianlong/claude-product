import {
  EMOJIS,
  MAX_AMOUNT,
  MAX_CATEGORIES,
  MAX_NOTE_LENGTH,
  MAX_RECORDS,
  MIN_DATE,
  NAME_MAX_LENGTH,
  OTHER_COLOR,
  OTHER_ID,
  PAYMENTS,
  PRESET_CATEGORIES,
  SCHEMA_VERSION,
  createEmptyData,
  isCategoryColor,
} from '@/constants/ledger'
import type {
  Category,
  CategoryInput,
  LedgerData,
  LedgerRecord,
  PaymentMethod,
  RecordInput,
  Settings,
  ValidationResult,
} from '@/types/ledger'
import { isValidDate } from './date'
import { codePoints } from './util'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function trimName(value: unknown): string {
  return String(value ?? '').trim()
}

export function nameKey(value: unknown): string {
  return trimName(value).toLowerCase()
}

function isPayment(value: unknown): value is PaymentMethod {
  return typeof value === 'string' && (PAYMENTS as string[]).includes(value)
}

/** 校验单个分类的字段（不检查重名与 ID 重复） */
export function checkCategoryFields(raw: Record<string, unknown>): string | null {
  if (typeof raw.id !== 'string' || !/^[A-Za-z0-9_]{1,40}$/.test(raw.id)) return 'ID 不合法'
  const name = trimName(raw.name)
  if (!name || codePoints(name) > NAME_MAX_LENGTH) return '名称不合法'
  if (typeof raw.icon !== 'string' || !raw.icon || codePoints(raw.icon) > 8) return '图标不合法'
  if (!isCategoryColor(raw.color) && raw.color !== OTHER_COLOR) return '颜色不合法'
  if (raw.order !== undefined && !Number.isInteger(raw.order)) return '排序不合法'
  return null
}

export function checkRecordFields(
  raw: Record<string, unknown>,
  categoryIds: Set<string>,
): string | null {
  if (typeof raw.id !== 'string' || !raw.id || raw.id.length > 60) return 'ID 不合法'
  if (!Number.isInteger(raw.amount) || (raw.amount as number) <= 0 || (raw.amount as number) > MAX_AMOUNT) {
    return '金额不合法'
  }
  if (typeof raw.categoryId !== 'string' || !categoryIds.has(raw.categoryId)) return '分类不存在'
  if (!isValidDate(raw.date) || raw.date < MIN_DATE) return '日期不合法'
  if (raw.time != null && (typeof raw.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time))) {
    return '时间不合法'
  }
  if (raw.note != null && (typeof raw.note !== 'string' || codePoints(raw.note) > MAX_NOTE_LENGTH)) {
    return '备注不合法'
  }
  if (raw.payment != null && !isPayment(raw.payment)) return '支付方式不合法'
  return null
}

/** 「其他」固定排在最后；排序后重排 order 为 1..n */
export function reindex(data: LedgerData): void {
  const decorated = data.categories.map((category, index) => ({ category, index }))
  decorated.sort((a, b) => {
    const ao = a.category.id === OTHER_ID ? 1 : 0
    const bo = b.category.id === OTHER_ID ? 1 : 0
    if (ao !== bo) return ao - bo
    return a.category.order - b.category.order || a.index - b.index
  })
  data.categories = decorated.map(({ category }, index) => {
    category.order = index + 1
    return category
  })
}

/**
 * 校验并规范化整份数据。任何一条不合法都整体拒绝，不做部分修复。
 * 启动读取与备份导入共用这一套规则。
 */
export function validateData(obj: unknown): ValidationResult {
  const errors: string[] = []
  if (!isPlainObject(obj)) return { ok: false, errors: ['数据格式不正确'], totalErrors: 1 }
  if (
    !Number.isInteger(obj.schemaVersion) ||
    (obj.schemaVersion as number) < 1 ||
    (obj.schemaVersion as number) > SCHEMA_VERSION
  ) {
    errors.push('数据版本不兼容')
  }
  if (!Array.isArray(obj.categories)) errors.push('缺少分类列表')
  if (!Array.isArray(obj.records)) errors.push('缺少账单列表')
  if (errors.length) return { ok: false, errors, totalErrors: errors.length }

  const categories: Category[] = []
  const categoryIds = new Set<string>()
  const names = new Set<string>()

  ;(obj.categories as unknown[]).forEach((raw, index) => {
    if (!isPlainObject(raw)) {
      errors.push(`第 ${index + 1} 个分类：不是有效的分类`)
      return
    }
    const err = checkCategoryFields(raw)
    if (err) {
      errors.push(`第 ${index + 1} 个分类：${err}`)
      return
    }
    const id = raw.id as string
    const name = trimName(raw.name)
    if (categoryIds.has(id)) {
      errors.push(`分类 ID 重复：${id}`)
      return
    }
    if (names.has(nameKey(name))) {
      errors.push(`分类名称重复：${name}`)
      return
    }
    categoryIds.add(id)
    names.add(nameKey(name))
    categories.push({
      id,
      name,
      icon: raw.icon as string,
      color: id === OTHER_ID ? OTHER_COLOR : (raw.color as string),
      order: Number.isInteger(raw.order) ? (raw.order as number) : index + 1,
      preset: raw.preset === true,
    })
  })

  if (!categoryIds.has(OTHER_ID)) {
    // 备份里没有「其他」时自动补充，固定排在最后
    const fallback = PRESET_CATEGORIES[PRESET_CATEGORIES.length - 1]!
    categories.push({
      id: OTHER_ID,
      name: fallback.name,
      icon: fallback.icon,
      color: OTHER_COLOR,
      order: 0,
      preset: true,
    })
    categoryIds.add(OTHER_ID)
  }
  if (categories.length > MAX_CATEGORIES) errors.push(`分类数量超过 ${MAX_CATEGORIES} 个`)

  const records: LedgerRecord[] = []
  const recordIds = new Set<string>()
  const now = new Date().toISOString()

  ;(obj.records as unknown[]).forEach((raw, index) => {
    if (!isPlainObject(raw)) {
      errors.push(`第 ${index + 1} 笔账单：不是有效的账单`)
      return
    }
    const err = checkRecordFields(raw, categoryIds)
    if (err) {
      errors.push(`第 ${index + 1} 笔账单：${err}`)
      return
    }
    const id = raw.id as string
    if (recordIds.has(id)) {
      errors.push(`账单 ID 重复：${id}`)
      return
    }
    recordIds.add(id)
    records.push({
      id,
      amount: raw.amount as number,
      categoryId: raw.categoryId as string,
      date: raw.date as string,
      time: raw.time == null ? null : (raw.time as string),
      note: raw.note == null ? '' : (raw.note as string),
      payment: raw.payment == null ? null : (raw.payment as PaymentMethod),
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
    })
  })

  if (records.length > MAX_RECORDS) errors.push(`账单数量超过 ${MAX_RECORDS} 笔`)
  if (errors.length) {
    return { ok: false, errors: errors.slice(0, 6), totalErrors: errors.length }
  }

  const rawSettings = isPlainObject(obj.settings) ? obj.settings : {}
  const settings: Settings = {
    lastCategoryId: categoryIds.has(rawSettings.lastCategoryId as string)
      ? (rawSettings.lastCategoryId as string)
      : OTHER_ID,
    lastPayment: isPayment(rawSettings.lastPayment) ? rawSettings.lastPayment : null,
    lastBackupAt:
      typeof rawSettings.lastBackupAt === 'string' && !Number.isNaN(Date.parse(rawSettings.lastBackupAt))
        ? rawSettings.lastBackupAt
        : null,
  }

  const data: LedgerData = {
    schemaVersion: SCHEMA_VERSION,
    records,
    categories,
    settings,
  }
  reindex(data)
  return { ok: true, errors: [], data }
}

export function createDefaultData(): LedgerData {
  return createEmptyData()
}

/** 记一笔 / 编辑账单时的输入校验，返回错误文案或 null */
export function checkRecordInput(
  input: RecordInput,
  categories: Category[],
  today: string,
  allowDate?: string,
): string | null {
  if (!Number.isInteger(input.amount) || input.amount <= 0 || input.amount > MAX_AMOUNT) {
    return '请输入正确的金额'
  }
  if (!categories.some((c) => c.id === input.categoryId)) return '请选择分类'
  if (!isValidDate(input.date) || input.date < MIN_DATE) return '日期不正确'
  if (allowDate !== input.date && input.date > today) return '日期不能晚于今天'
  const note = String(input.note ?? '').trim()
  if (codePoints(note) > MAX_NOTE_LENGTH) return `备注最多 ${MAX_NOTE_LENGTH} 字`
  return null
}

/** 新增 / 编辑分类时的输入校验，返回错误文案或 null */
export function checkCategoryInput(
  input: CategoryInput,
  categories: Category[],
  selfId: string | null,
): string | null {
  const name = trimName(input.name)
  if (!name || codePoints(name) > NAME_MAX_LENGTH) {
    return `请输入 1 到 ${NAME_MAX_LENGTH} 个字的分类名称`
  }
  if (categories.some((c) => c.id !== selfId && nameKey(c.name) === nameKey(name))) {
    return '分类名称已存在'
  }
  if (!EMOJIS.includes(input.icon)) return '请选择图标'
  if (!isCategoryColor(input.color)) return '请选择颜色'
  return null
}

export interface BackupReminder {
  never: boolean
  days: number
}

/** 从未备份且 ≥20 笔，或距上次备份超过 30 天时提醒 */
export function getBackupReminder(data: LedgerData, nowMs: number = Date.now()): BackupReminder | null {
  const at = data.settings.lastBackupAt
  if (!at) {
    return data.records.length >= 20 ? { never: true, days: 0 } : null
  }
  const parsed = Date.parse(at)
  if (Number.isNaN(parsed)) return null
  const days = Math.floor((nowMs - parsed) / 86400000)
  return days > 30 ? { never: false, days } : null
}
