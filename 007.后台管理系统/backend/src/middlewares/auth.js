import { HttpError } from '../common/httpError.js'
import { hashSessionToken } from '../utils/crypto.js'

const BEARER_PATTERN = /^Bearer\s+(\S+)$/i

/**
 * 校验后台 Bearer 会话令牌：令牌哈希匹配、未撤销、未过期，且管理员为 ACTIVE。
 * 角色每次从数据库实时读取，因此改角色/禁用账号立即生效。
 */
export function createRequireAdmin({ pool }) {
  return async function requireAdmin(req, _res, next) {
    const header = req.get('authorization')
    if (!header) {
      next(new HttpError(401, 'UNAUTHORIZED', '请先登录'))
      return
    }
    const match = BEARER_PATTERN.exec(header.trim())
    if (!match) {
      next(new HttpError(401, 'UNAUTHORIZED', '登录凭证格式不正确'))
      return
    }

    const tokenHash = hashSessionToken(match[1])
    const [rows] = await pool.execute(
      `SELECT s.id AS session_id, a.id AS admin_id, a.username, a.display_name, a.status,
              r.code AS role_code, r.name AS role_name
         FROM admin_sessions s
         JOIN admin_users a ON a.id = s.admin_user_id
         JOIN admin_roles r ON r.id = a.role_id
        WHERE s.token_hash = ?
          AND s.revoked_at IS NULL
          AND s.expires_at > UTC_TIMESTAMP(3)
        LIMIT 1`,
      [tokenHash],
    )
    const row = rows[0]
    if (!row || row.status !== 'ACTIVE') {
      next(new HttpError(401, 'UNAUTHORIZED', '登录已失效，请重新登录'))
      return
    }

    await pool.execute('UPDATE admin_sessions SET last_seen_at = UTC_TIMESTAMP(3) WHERE id = ?', [
      row.session_id,
    ])

    req.admin = {
      id: String(row.admin_id),
      username: row.username,
      displayName: row.display_name ?? null,
      roleCode: row.role_code,
      roleName: row.role_name,
      sessionId: String(row.session_id),
    }
    next()
  }
}

export function requireRole(...roles) {
  return function checkRole(req, _res, next) {
    if (!req.admin || !roles.includes(req.admin.roleCode)) {
      next(new HttpError(403, 'FORBIDDEN', '没有权限访问该功能'))
      return
    }
    next()
  }
}
