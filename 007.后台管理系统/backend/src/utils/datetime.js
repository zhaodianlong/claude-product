import { DateTime } from 'luxon'
import { HttpError } from '../common/httpError.js'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function invalid(message) {
  return new HttpError(400, 'VALIDATION_ERROR', message)
}

function parseLocalDate(raw, timezone, label) {
  if (typeof raw !== 'string' || !DATE_PATTERN.test(raw)) {
    throw invalid(`${label}格式应为 YYYY-MM-DD`)
  }
  const date = DateTime.fromISO(raw, { zone: timezone }).startOf('day')
  if (!date.isValid || date.toISODate() !== raw) {
    throw invalid(`${label}不正确`)
  }
  return date
}

/**
 * 解析 [from, to] 本地日期范围（Asia/Shanghai 等 IANA 时区，两端都包含）：
 * - 都未传时默认最近 defaultDays 天（含今天）；
 * - 只传一个时，另一个按 defaultDays 或今天补齐；
 * - 同时返回用于 UTC 时间戳字段（created_at / last_login_at）的 [startUtc, endUtcExclusive)。
 */
export function resolveRange(query, timezone, options = {}) {
  const defaultDays = options.defaultDays ?? 30
  const today = DateTime.now().setZone(timezone).startOf('day')

  let fromDate
  let toDate
  if (query.from === undefined && query.to === undefined) {
    toDate = today
    fromDate = today.minus({ days: defaultDays - 1 })
  } else {
    toDate = query.to === undefined ? today : parseLocalDate(String(query.to), timezone, '结束日期')
    fromDate = query.from === undefined
      ? toDate.minus({ days: defaultDays - 1 })
      : parseLocalDate(String(query.from), timezone, '开始日期')
  }

  if (fromDate > toDate) {
    throw invalid('开始日期不能晚于结束日期')
  }

  const endExclusive = toDate.plus({ days: 1 })
  return {
    from: fromDate.toISODate(),
    to: toDate.toISODate(),
    startUtc: fromDate.toUTC().toFormat('yyyy-MM-dd HH:mm:ss.SSS'),
    endUtcExclusive: endExclusive.toUTC().toFormat('yyyy-MM-dd HH:mm:ss.SSS'),
  }
}

/** 可选日期范围：都不传返回 null；只传一端视为参数错误 */
export function resolveOptionalRange(query, timezone) {
  if (query.from === undefined && query.to === undefined) return null
  if (query.from === undefined || query.to === undefined) {
    throw invalid('请同时提供开始日期和结束日期')
  }
  return resolveRange(query, timezone)
}

/** 生成 [from, to] 之间完整的本地日期字符串数组 */
export function dateStringsBetween(from, to, timezone) {
  const dates = []
  let cursor = DateTime.fromISO(from, { zone: timezone }).startOf('day')
  const end = DateTime.fromISO(to, { zone: timezone }).startOf('day')
  while (cursor <= end) {
    dates.push(cursor.toISODate())
    cursor = cursor.plus({ days: 1 })
  }
  return dates
}

/** 把视图/表里的 UTC 时间戳转换成指定时区的本地日期 YYYY-MM-DD */
export function localDateOf(value, timezone) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return DateTime.fromJSDate(date, { zone: 'utc' }).setZone(timezone).toISODate()
}

export function parsePagination(query, options = {}) {
  const allowedSizes = options.allowedSizes ?? [20, 50, 100]
  const defaultSize = options.defaultSize ?? 20
  const pageRaw = query.page === undefined ? '1' : String(query.page)
  if (!/^[1-9]\d*$/.test(pageRaw)) throw invalid('页码不正确')
  const page = Number(pageRaw)

  let pageSize = defaultSize
  if (query.pageSize !== undefined) {
    const sizeRaw = String(query.pageSize)
    if (!/^\d+$/.test(sizeRaw) || !allowedSizes.includes(Number(sizeRaw))) {
      throw invalid(`每页条数只能是 ${allowedSizes.join(' / ')}`)
    }
    pageSize = Number(sizeRaw)
  }

  return {
    page,
    pageSize,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  }
}

export function requireNumericId(raw, message = 'ID 不正确') {
  const value = String(raw ?? '')
  if (!/^[1-9]\d{0,19}$/.test(value)) throw invalid(message)
  return value
}

export function parseNonNegativeInt(raw, fieldLabel) {
  const value = String(raw)
  if (!/^\d{1,12}$/.test(value)) throw invalid(`${fieldLabel}必须是非负整数`)
  return Number(value)
}

/** 转义 LIKE 模式中的通配符，与 SQL 的 ESCAPE '\\' 配合 */
export function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, (char) => `\\${char}`)
}
