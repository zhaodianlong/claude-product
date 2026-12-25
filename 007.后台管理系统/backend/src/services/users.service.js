import { HttpError } from '../common/httpError.js'
import {
  escapeLike,
  parsePagination,
  requireNumericId,
  resolveOptionalRange,
} from '../utils/datetime.js'
import { mapRecordRow, mapUserRow, toIso, toNumber } from '../utils/serialize.js'

const SORTS = ['createdAt', 'lastLoginAt', 'expense']

export function createUsersService({ pool, timezone }) {
  async function list(query = {}) {
    const { page, pageSize, limit, offset } = parsePagination(query)
    const keyword = typeof query.keyword === 'string' ? query.keyword.trim().slice(0, 64) : ''
    const range = resolveOptionalRange(query, timezone) // 注册时间（created_at，本地日期）
    const sort = SORTS.includes(String(query.sort)) ? String(query.sort) : 'createdAt'

    const where = []
    const params = []
    if (keyword) {
      const pattern = `%${escapeLike(keyword)}%`
      where.push("(u.account LIKE ? ESCAPE '\\\\' OR CAST(u.id AS CHAR) = ?)")
      params.push(pattern, keyword)
    }
    if (range) {
      where.push('u.created_at >= ? AND u.created_at < ?')
      params.push(range.startUtc, range.endUtcExclusive)
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''

    let orderBy = 'u.created_at DESC, u.id DESC'
    if (sort === 'lastLoginAt') {
      orderBy = '(u.last_login_at IS NULL) ASC, u.last_login_at DESC, u.id DESC'
    } else if (sort === 'expense') {
      orderBy = 'total_cents DESC, u.id ASC'
    }

    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS cnt FROM v_ledger_users u ${whereSql}`,
      params,
    )
    const total = toNumber(countRows[0].cnt)

    const [rows] = await pool.execute(
      `SELECT u.id, u.account, u.created_at, u.updated_at, u.last_login_at,
              COALESCE(r.record_count, 0) AS record_count,
              COALESCE(r.total_cents, 0) AS total_cents
         FROM v_ledger_users u
         LEFT JOIN (
           SELECT user_id, COUNT(*) AS record_count, SUM(amount) AS total_cents
             FROM v_ledger_record_detail
            GROUP BY user_id
         ) r ON r.user_id = u.id
         ${whereSql}
        ORDER BY ${orderBy}
        LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    )

    return {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      items: rows.map((row) => ({
        ...mapUserRow(row),
        recordCount: toNumber(row.record_count),
        totalCents: toNumber(row.total_cents),
      })),
    }
  }

  async function detail(rawId, query = {}) {
    const userId = requireNumericId(rawId, '用户 ID 不正确')
    const range = resolveOptionalRange(query, timezone)

    const [userRows] = await pool.execute(
      `SELECT id, account, created_at, updated_at, last_login_at
         FROM v_ledger_users WHERE id = ? LIMIT 1`,
      [userId],
    )
    const user = userRows[0]
    if (!user) throw new HttpError(404, 'NOT_FOUND', '用户不存在')

    const [settingsRows] = await pool.execute(
      `SELECT last_category_id, last_payment, last_backup_at
         FROM v_ledger_user_settings WHERE user_id = ? LIMIT 1`,
      [userId],
    )
    const settingsRow = settingsRows[0] ?? null
    let lastCategoryName = null
    if (settingsRow?.last_category_id) {
      const [categoryRows] = await pool.execute(
        'SELECT name FROM v_ledger_categories WHERE user_id = ? AND id = ? LIMIT 1',
        [userId, settingsRow.last_category_id],
      )
      lastCategoryName = categoryRows[0]?.name ?? null
    }

    const rangeSql = range ? 'AND spend_date >= ? AND spend_date <= ?' : ''
    const rangeParams = range ? [range.from, range.to] : []

    const [summaryRows] = await pool.execute(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total_cents,
              DATE_FORMAT(MIN(spend_date), '%Y-%m-%d') AS first_spend_date,
              DATE_FORMAT(MAX(spend_date), '%Y-%m-%d') AS last_spend_date
         FROM v_ledger_record_detail
        WHERE user_id = ? ${rangeSql}`,
      [userId, ...rangeParams],
    )
    const summary = summaryRows[0]
    const totalCents = toNumber(summary.total_cents)

    const [categoryRows] = await pool.execute(
      `SELECT category_id, category_name, category_icon, category_color,
              COUNT(*) AS cnt, SUM(amount) AS total_cents
         FROM v_ledger_record_detail
        WHERE user_id = ? ${rangeSql}
        GROUP BY category_id, category_name, category_icon, category_color
        ORDER BY SUM(amount) DESC, category_name ASC`,
      [userId, ...rangeParams],
    )
    const categories = categoryRows.map((row) => {
      const categoryTotal = toNumber(row.total_cents)
      return {
        categoryId: row.category_id,
        name: row.category_name ?? '未知分类',
        icon: row.category_icon ?? null,
        color: row.category_color ?? null,
        totalCents: categoryTotal,
        count: toNumber(row.cnt),
        percentage: totalCents > 0 ? (categoryTotal / totalCents) * 100 : 0,
      }
    })

    const [monthRows] = await pool.execute(
      `SELECT DATE_FORMAT(spend_date, '%Y-%m') AS month,
              COUNT(*) AS cnt, SUM(amount) AS total_cents
         FROM v_ledger_record_detail
        WHERE user_id = ?
        GROUP BY DATE_FORMAT(spend_date, '%Y-%m')
        ORDER BY month ASC`,
      [userId],
    )
    const monthlyTrend = monthRows.map((row) => ({
      month: row.month,
      totalCents: toNumber(row.total_cents),
      count: toNumber(row.cnt),
    }))

    const [recentRows] = await pool.execute(
      `SELECT r.user_id, r.account, r.id, r.amount, r.category_id,
              r.category_name, r.category_icon, r.category_color,
              DATE_FORMAT(r.spend_date, '%Y-%m-%d') AS spend_date,
              TIME_FORMAT(r.record_time, '%H:%i') AS record_time,
              r.note, r.payment, r.created_at, r.updated_at
         FROM v_ledger_record_detail r
        WHERE r.user_id = ?
        ORDER BY r.spend_date DESC, r.record_time DESC, r.created_at DESC, r.id DESC
        LIMIT 10`,
      [userId],
    )

    return {
      user: mapUserRow(user),
      settings: {
        lastCategoryId: settingsRow?.last_category_id ?? null,
        lastCategoryName,
        lastPayment: settingsRow?.last_payment ?? null,
        lastBackupAt: toIso(settingsRow?.last_backup_at),
      },
      range: range ? { from: range.from, to: range.to } : null,
      summary: {
        totalCents,
        count: toNumber(summary.cnt),
        firstSpendDate: summary.first_spend_date ?? null,
        lastSpendDate: summary.last_spend_date ?? null,
      },
      categories,
      monthlyTrend,
      recentRecords: recentRows.map((row) => mapRecordRow(row)),
    }
  }

  return { list, detail }
}
