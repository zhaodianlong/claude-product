import { HttpError } from '../utils/httpError.js'
import { generateRecordId } from '../utils/id.js'
import { withTransaction } from '../utils/transaction.js'
import { getZonedNow, resolveMonth } from '../utils/datetime.js'
import { parseRecordInput } from '../schemas/record.schema.js'

const MAX_RECORDS_PER_USER = 10_000

const CATEGORY_COLUMNS = `
  c.id, c.name, c.icon, c.color, c.sort_order, c.is_preset
`

const RECORD_COLUMNS = `
  r.id, r.amount, r.category_id,
  DATE_FORMAT(r.spend_date, '%Y-%m-%d') AS spend_date,
  TIME_FORMAT(r.record_time, '%H:%i') AS record_time,
  r.note, r.payment, r.created_at, r.updated_at,
  c.id AS c_id, c.name AS c_name, c.icon AS c_icon, c.color AS c_color,
  c.sort_order AS c_sort_order, c.is_preset AS c_is_preset
`

function toIso(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function mapCategoryRow(row) {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    order: Number(row.sort_order),
    preset: Boolean(row.is_preset),
  }
}

export function mapJoinedRecord(row) {
  return {
    id: row.id,
    amount: Number(row.amount),
    categoryId: row.category_id,
    date: row.spend_date,
    time: row.record_time ?? null,
    note: row.note,
    payment: row.payment ?? null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    category: {
      id: row.c_id,
      name: row.c_name,
      icon: row.c_icon,
      color: row.c_color,
      order: Number(row.c_sort_order),
      preset: Boolean(row.c_is_preset),
    },
  }
}

export function createRecordService({ pool, timezone }) {
  const nowAt = () => getZonedNow(timezone)

  async function findCategory(userId, categoryId, executor = pool) {
    const [rows] = await executor.execute(
      `SELECT ${CATEGORY_COLUMNS} FROM categories c WHERE c.user_id = ? AND c.id = ? LIMIT 1`,
      [userId, categoryId],
    )
    return rows[0] ? mapCategoryRow(rows[0]) : null
  }

  async function findRecord(userId, recordId, executor = pool) {
    if (typeof recordId !== 'string' || !recordId || recordId.length > 60) return null
    const [rows] = await executor.execute(
      `SELECT ${RECORD_COLUMNS}
         FROM records r
         JOIN categories c ON c.user_id = r.user_id AND c.id = r.category_id
        WHERE r.user_id = ? AND r.id = ?
        LIMIT 1`,
      [userId, recordId],
    )
    return rows[0] ? mapJoinedRecord(rows[0]) : null
  }

  async function listCategories(userId) {
    const [rows] = await pool.execute(
      `SELECT ${CATEGORY_COLUMNS} FROM categories c WHERE c.user_id = ? ORDER BY c.sort_order ASC, c.id ASC`,
      [userId],
    )
    return rows.map(mapCategoryRow)
  }

  async function getSettings(userId) {
    const [rows] = await pool.execute(
      'SELECT last_category_id, last_payment, last_backup_at FROM user_settings WHERE user_id = ? LIMIT 1',
      [userId],
    )
    const row = rows[0]
    if (!row) {
      return { lastCategoryId: 'c_other', lastPayment: null, lastBackupAt: null }
    }
    return {
      lastCategoryId: row.last_category_id,
      lastPayment: row.last_payment ?? null,
      lastBackupAt: toIso(row.last_backup_at),
    }
  }

  /** 首页账单列表：按月返回账单、分类信息与月度概览 */
  async function listRecords(userId, monthInput) {
    const now = nowAt()
    const range = resolveMonth(monthInput, now)

    const [rows] = await pool.execute(
      `SELECT ${RECORD_COLUMNS}
         FROM records r
         JOIN categories c ON c.user_id = r.user_id AND c.id = r.category_id
        WHERE r.user_id = ? AND r.spend_date >= ? AND r.spend_date < ?
        ORDER BY r.spend_date DESC, r.record_time DESC, r.created_at DESC, r.id DESC`,
      [userId, range.startDate, range.endDate],
    )

    const [summaryRows] = await pool.execute(
      `SELECT
         COALESCE(SUM(amount), 0) AS total_cents,
         COUNT(*) AS record_count,
         COALESCE(SUM(CASE WHEN spend_date = ? THEN amount ELSE 0 END), 0) AS today_cents
       FROM records
       WHERE user_id = ? AND spend_date >= ? AND spend_date < ?`,
      [now.date, userId, range.startDate, range.endDate],
    )
    const summary = summaryRows[0]

    return {
      month: range.month,
      isCurrentMonth: range.isCurrentMonth,
      summary: {
        totalCents: Number(summary.total_cents),
        count: Number(summary.record_count),
        todayTotalCents: Number(summary.today_cents),
      },
      records: rows.map(mapJoinedRecord),
    }
  }

  async function getRecord(userId, recordId) {
    const record = await findRecord(userId, recordId)
    if (!record) throw new HttpError(404, 'NOT_FOUND', '账单不存在')
    return record
  }

  async function createRecord(userId, body) {
    const now = nowAt()
    const input = parseRecordInput(body, now)

    if (!(await findCategory(userId, input.categoryId))) {
      throw new HttpError(400, 'VALIDATION_ERROR', '分类不存在')
    }

    const [countRows] = await pool.execute(
      'SELECT COUNT(*) AS record_count FROM records WHERE user_id = ?',
      [userId],
    )
    if (Number(countRows[0].record_count) >= MAX_RECORDS_PER_USER) {
      throw new HttpError(
        409,
        'RECORD_LIMIT_REACHED',
        `账单已达 ${MAX_RECORDS_PER_USER.toLocaleString('en-US')} 笔上限，请先导出备份`,
      )
    }

    const id = generateRecordId()
    const recordTime = `${now.time}:00`

    await withTransaction(pool, async (connection) => {
      await connection.execute(
        `INSERT INTO records
           (user_id, id, amount, category_id, spend_date, record_time, note, payment, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3))`,
        [userId, id, input.amount, input.categoryId, input.date, recordTime, input.note],
      )
      await connection.execute(
        'UPDATE user_settings SET last_category_id = ? WHERE user_id = ?',
        [input.categoryId, userId],
      )
    })

    return getRecord(userId, id)
  }

  async function updateRecord(userId, recordId, body) {
    const existing = await findRecord(userId, recordId)
    if (!existing) throw new HttpError(404, 'NOT_FOUND', '账单不存在')

    const now = nowAt()
    const input = parseRecordInput(body, now)

    if (!(await findCategory(userId, input.categoryId))) {
      throw new HttpError(400, 'VALIDATION_ERROR', '分类不存在')
    }

    await withTransaction(pool, async (connection) => {
      const [result] = await connection.execute(
        `UPDATE records
            SET amount = ?, category_id = ?, spend_date = ?, note = ?, updated_at = UTC_TIMESTAMP(3)
          WHERE user_id = ? AND id = ?`,
        [input.amount, input.categoryId, input.date, input.note, userId, recordId],
      )
      if (result.affectedRows === 0) {
        throw new HttpError(404, 'NOT_FOUND', '账单不存在')
      }
      await connection.execute(
        'UPDATE user_settings SET last_category_id = ? WHERE user_id = ?',
        [input.categoryId, userId],
      )
    })

    return getRecord(userId, recordId)
  }

  async function deleteRecord(userId, recordId) {
    if (typeof recordId !== 'string' || !recordId || recordId.length > 60) {
      throw new HttpError(404, 'NOT_FOUND', '账单不存在')
    }
    const [result] = await pool.execute(
      'DELETE FROM records WHERE user_id = ? AND id = ?',
      [userId, recordId],
    )
    if (result.affectedRows === 0) {
      throw new HttpError(404, 'NOT_FOUND', '账单不存在')
    }
    return { id: recordId }
  }

  return {
    listCategories,
    getSettings,
    listRecords,
    getRecord,
    createRecord,
    updateRecord,
    deleteRecord,
  }
}
