import { HttpError } from '../common/httpError.js'
import { parsePagination, requireNumericId, resolveOptionalRange } from '../utils/datetime.js'
import { toIso } from '../utils/serialize.js'

const RESULTS = ['SUCCESS', 'FAILURE', 'DENIED']
const ACTION_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/

function invalid(message) {
  return new HttpError(400, 'VALIDATION_ERROR', message)
}

export function createAuditService({ pool, timezone }) {
  /**
   * 写入一条审计日志；审计失败不应反过来中断主业务，因此只记录服务端错误日志。
   * @param {object} entry
   * @param {import('mysql2/promise').Pool | import('mysql2/promise').PoolConnection} [executor]
   */
  async function write(entry, executor = pool) {
    try {
      const detail = entry.detail == null ? null : JSON.stringify(entry.detail)
      await executor.execute(
        `INSERT INTO admin_audit_logs
           (admin_user_id, admin_username, action, target_type, target_id, result, ip_address, user_agent, detail)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          entry.adminUserId ?? null,
          entry.adminUsername ?? null,
          entry.action,
          entry.targetType ?? null,
          entry.targetId == null ? null : String(entry.targetId),
          entry.result,
          entry.ipAddress ?? null,
          entry.userAgent ?? null,
          detail,
        ],
      )
    } catch (error) {
      console.error('[admin-backend] 写入审计日志失败：', error?.message || error)
    }
  }

  async function list(query) {
    const { page, pageSize, limit, offset } = parsePagination(query)
    const range = resolveOptionalRange(query, timezone)
    const where = []
    const params = []

    if (query.adminId !== undefined && String(query.adminId) !== '') {
      where.push('admin_user_id = ?')
      params.push(requireNumericId(query.adminId, '管理员 ID 不正确'))
    }
    if (query.action !== undefined && String(query.action) !== '') {
      const action = String(query.action)
      if (!ACTION_PATTERN.test(action)) throw invalid('动作编码不正确')
      where.push('action = ?')
      params.push(action)
    }
    if (query.result !== undefined && String(query.result) !== '') {
      const result = String(query.result)
      if (!RESULTS.includes(result)) throw invalid('结果筛选不正确')
      where.push('result = ?')
      params.push(result)
    }
    if (range) {
      where.push('created_at >= ? AND created_at < ?')
      params.push(range.startUtc, range.endUtcExclusive)
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS cnt FROM admin_audit_logs ${whereSql}`,
      params,
    )
    const total = Number(countRows[0].cnt)

    const [rows] = await pool.execute(
      `SELECT id, admin_user_id, admin_username, action, target_type, target_id, result,
              ip_address, user_agent, detail, created_at
         FROM admin_audit_logs
         ${whereSql}
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    )

    return {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      items: rows.map((row) => {
        let detail = row.detail
        if (typeof detail === 'string') {
          try {
            detail = JSON.parse(detail)
          } catch {
            /* 保留原始字符串 */
          }
        }
        return {
          id: String(row.id),
          adminUserId: row.admin_user_id == null ? null : String(row.admin_user_id),
          adminUsername: row.admin_username ?? null,
          action: row.action,
          targetType: row.target_type ?? null,
          targetId: row.target_id ?? null,
          result: row.result,
          ipAddress: row.ip_address ?? null,
          userAgent: row.user_agent ?? null,
          detail: detail ?? null,
          createdAt: toIso(row.created_at),
        }
      }),
    }
  }

  return { write, list }
}
