import { HttpError } from '../utils/httpError.js'
import { isValidDateString, MIN_DATE } from '../utils/datetime.js'

const ALLOWED_FIELDS = new Set(['amount', 'categoryId', 'date', 'note'])
const MAX_AMOUNT_CENTS = 99_999_999
const MAX_NOTE_LENGTH = 100

function invalid(message) {
  return new HttpError(400, 'VALIDATION_ERROR', message)
}

/**
 * 校验新增/编辑账单的请求体（两种操作使用同一套字段，编辑时不允许修改 time）。
 * 成功返回规范化后的 { amount, categoryId, date, note }。
 */
export function parseRecordInput(body, now) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw invalid('请求体格式不正确')
  }

  for (const key of Object.keys(body)) {
    if (!ALLOWED_FIELDS.has(key)) {
      throw invalid(`不支持的字段：${key}`)
    }
  }

  const { amount, categoryId, date, note } = body

  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_AMOUNT_CENTS) {
    throw invalid('金额必须是 1 到 99999999 之间的整数（单位：分）')
  }

  if (typeof categoryId !== 'string' || !categoryId.trim() || categoryId.trim().length > 40) {
    throw invalid('请选择分类')
  }

  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw invalid('日期格式应为 YYYY-MM-DD')
  }
  if (!isValidDateString(date)) {
    throw invalid('日期不正确')
  }
  if (date < MIN_DATE) {
    throw invalid(`日期不能早于 ${MIN_DATE}`)
  }
  if (date > now.date) {
    throw invalid('日期不能晚于今天')
  }

  let normalizedNote = ''
  if (note !== undefined) {
    if (typeof note !== 'string') {
      throw invalid('备注必须是文本')
    }
    normalizedNote = note.trim()
    if (Array.from(normalizedNote).length > MAX_NOTE_LENGTH) {
      throw invalid(`备注最多 ${MAX_NOTE_LENGTH} 字`)
    }
  }

  return {
    amount,
    categoryId: categoryId.trim(),
    date,
    note: normalizedNote,
  }
}
