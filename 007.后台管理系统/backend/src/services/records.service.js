import { HttpError } from '../common/httpError.js'
import {
  escapeLike,
  parseNonNegativeInt,
  parsePagination,
  requireNumericId,
  resolveOptionalRange,
} from '../utils/datetime.js'
import { mapRecordRow, toNumber } from '../utils/serialize.js'

function invalid(message) {
  return new HttpError(400, 'VALIDATION_ERROR', message)
}

export function createRecordsService({ pool, timezone }) {
  async function list(query = {}) {
    const { page, pageSize, limit, offset } = parsePagination(query)
    const range = resolveOptionalRange(query, timezone) // 消费日期 spend_date，本地日期闭区间

    const where = []
    const params = []

    if (query.userId !== undefined && String(query.userId) !== '') {
      where.push('user_id = ?')
      params.push(requireNumericId(query.userId, '用户 ID 不正确'))
    }
    if (query.account !== undefined && String(query.account).trim() !== '') {
      const account = String(query.account).trim().slice(0, 64)
      where.push("account LIKE ? ESCAPE '\\\\'")
      params.push(`%${escapeLike(account)}%`)
    }
    if (query.categoryId !== undefined && String(query.categoryId) !== '') {
      const categoryId = String(query.categoryId).trim()
      if (!categoryId || categoryId.length > 40) throw invalid('分类不正确')
      where.push('category_id = ?')
      params.push(categoryId)
    }
    if (range) {
      where.push('spend_date >= ? AND spend_date <= ?')
      params.push(range.from, range.to)
    }

    let minAmountCents = null
    let maxAmountCents = null
    if (query.minAmountCents !== undefined && String(query.minAmountCents) !== '') {
      minAmountCents = parseNonNegativeInt(query.minAmountCents, '最低金额')
      where.push('amount >= ?')
      params.push(minAmountCents)
    }
    if (query.maxAmountCents !== undefined && String(query.maxAmountCents) !== '') {
      maxAmountCents = parseNonNegativeInt(query.maxAmountCents, '最高金额')
      where.push('amount <= ?')
      params.push(maxAmountCents)
    }
    if (minAmountCents !== null && maxAmountCents !== null && minAmountCents > maxAmountCents) {
      throw invalid('最低金额不能大于最高金额')
    }

    const keyword = typeof query.keyword === 'string' ? query.keyword.trim().slice(0, 100) : ''
    if (keyword) {
      where.push("note LIKE ? ESCAPE '\\\\'")
      params.push(`%${escapeLike(keyword)}%`)
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''

    const [summaryRows] = await pool.execute(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total_cents
         FROM v_ledger_record_detail ${whereSql}`,
      params,
    )
    const total = toNumber(summaryRows[0].cnt)

    const [rows] = await pool.execute(
      `SELECT user_id, account, id, amount, category_id,
              category_name, category_icon, category_color,
              DATE_FORMAT(spend_date, '%Y-%m-%d') AS spend_date,
              TIME_FORMAT(record_time, '%H:%i') AS record_time,
              note, payment, created_at, updated_at
         FROM v_ledger_record_detail
         ${whereSql}
        ORDER BY spend_date DESC, record_time DESC, created_at DESC, id DESC, user_id DESC
        LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    )

    return {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      summary: {
        count: total,
        totalCents: toNumber(summaryRows[0].total_cents),
      },
      items: rows.map((row) => mapRecordRow(row)),
    }
  }

  async function detail(rawUserId, recordId) {
    const userId = requireNumericId(rawUserId, '用户 ID 不正确')
    const id = String(recordId ?? '')
    if (!id || id.length > 60) throw new HttpError(404, 'NOT_FOUND', '账单不存在')

    const [rows] = await pool.execute(
      `SELECT user_id, account, id, amount, category_id,
              category_name, category_icon, category_color,
              DATE_FORMAT(spend_date, '%Y-%m-%d') AS spend_date,
              TIME_FORMAT(record_time, '%H:%i') AS record_time,
              note, payment, created_at, updated_at
         FROM v_ledger_record_detail
        WHERE user_id = ? AND id = ?
        LIMIT 1`,
      [userId, id],
    )
    if (!rows[0]) throw new HttpError(404, 'NOT_FOUND', '账单不存在')
    return mapRecordRow(rows[0])
  }

  return { list, detail }
}
