import { compare, hashSync } from 'bcryptjs'
import { HttpError } from '../common/httpError.js'
import { generateSessionToken, hashSessionToken } from '../utils/crypto.js'
import { withTransaction } from '../utils/transaction.js'

const DUMMY_HASH = hashSync('ledger-admin-dummy-password', 10)
const INVALID_CREDENTIALS = '用户名或密码错误'

function toDate(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function adminFromRow(row) {
  return {
    id: String(row.id),
    username: row.username,
    displayName: row.display_name ?? null,
    role: {
      code: row.role_code,
      name: row.role_name,
    },
  }
}

export function createAuthService({ pool, config, auditService }) {
  async function login({ username, password }, meta = {}) {
    const normalizedUsername = String(username ?? '').trim()
    const [rows] = await pool.execute(
      `SELECT a.id, a.username, a.password_hash, a.display_name, a.status, a.failed_login_count, a.locked_until,
              r.code AS role_code, r.name AS role_name
         FROM admin_users a
         JOIN admin_roles r ON r.id = a.role_id
        WHERE a.username = ?
        LIMIT 1`,
      [normalizedUsername],
    )
    const admin = rows[0] ?? null

    // 账号不存在时也做一次 bcrypt 比较，降低通过响应时间枚举用户名的风险
    const passwordMatches = await compare(password, admin?.password_hash ?? DUMMY_HASH)

    if (!admin) {
      await auditService.write({
        adminUsername: normalizedUsername || null,
        action: 'LOGIN_FAILED',
        result: 'FAILURE',
        ipAddress: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
        detail: { reason: 'invalid_credentials' },
      })
      throw new HttpError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS)
    }

    if (admin.status !== 'ACTIVE') {
      await auditService.write({
        adminUserId: admin.id,
        adminUsername: admin.username,
        action: 'LOGIN_FAILED',
        result: 'FAILURE',
        ipAddress: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
        detail: { reason: 'disabled' },
      })
      throw new HttpError(403, 'ACCOUNT_DISABLED', '账号已被禁用，请联系超级管理员')
    }

    const lockedUntil = toDate(admin.locked_until)
    if (lockedUntil && lockedUntil.getTime() > Date.now()) {
      await auditService.write({
        adminUserId: admin.id,
        adminUsername: admin.username,
        action: 'LOGIN_FAILED',
        result: 'FAILURE',
        ipAddress: meta.ip ?? null,
        userAgent: meta.userAgent ?? null,
        detail: { reason: 'locked' },
      })
      throw new HttpError(423, 'ACCOUNT_LOCKED', '登录失败次数过多，请稍后再试')
    }

    if (!passwordMatches) {
      const nextFailures = Number(admin.failed_login_count ?? 0) + 1
      if (nextFailures >= config.loginLock.maxFailures) {
        const lockUntil = new Date(Date.now() + config.loginLock.lockMinutes * 60 * 1000)
        await pool.execute(
          'UPDATE admin_users SET failed_login_count = 0, locked_until = ? WHERE id = ?',
          [lockUntil, admin.id],
        )
        await auditService.write({
          adminUserId: admin.id,
          adminUsername: admin.username,
          action: 'LOGIN_FAILED',
          result: 'FAILURE',
          ipAddress: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
          detail: { reason: 'invalid_password', failedCount: nextFailures, locked: true },
        })
      } else {
        await pool.execute(
          'UPDATE admin_users SET failed_login_count = ? WHERE id = ?',
          [nextFailures, admin.id],
        )
        await auditService.write({
          adminUserId: admin.id,
          adminUsername: admin.username,
          action: 'LOGIN_FAILED',
          result: 'FAILURE',
          ipAddress: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
          detail: { reason: 'invalid_password', failedCount: nextFailures, locked: false },
        })
      }
      throw new HttpError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS)
    }

    const token = generateSessionToken()
    const tokenHash = hashSessionToken(token)
    const expiresAt = new Date(Date.now() + config.session.ttlMinutes * 60 * 1000)

    await withTransaction(pool, async (connection) => {
      await connection.execute(
        `INSERT INTO admin_sessions
           (admin_user_id, token_hash, expires_at, ip_address, user_agent, last_seen_at)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(3))`,
        [admin.id, tokenHash, expiresAt, meta.ip ?? null, meta.userAgent ?? null],
      )
      await connection.execute(
        `UPDATE admin_users
            SET failed_login_count = 0, locked_until = NULL,
                last_login_at = UTC_TIMESTAMP(3), last_login_ip = ?
          WHERE id = ?`,
        [meta.ip ?? null, admin.id],
      )
      await auditService.write(
        {
          adminUserId: admin.id,
          adminUsername: admin.username,
          action: 'LOGIN_SUCCESS',
          result: 'SUCCESS',
          ipAddress: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
          detail: { role: admin.role_code },
        },
        connection,
      )
    })

    return {
      token,
      tokenType: 'Bearer',
      expiresAt: expiresAt.toISOString(),
      admin: adminFromRow(admin),
    }
  }

  async function logout(currentAdmin, meta = {}) {
    await pool.execute(
      'UPDATE admin_sessions SET revoked_at = UTC_TIMESTAMP(3) WHERE id = ? AND revoked_at IS NULL',
      [currentAdmin.sessionId],
    )
    await auditService.write({
      adminUserId: currentAdmin.id,
      adminUsername: currentAdmin.username,
      action: 'LOGOUT',
      result: 'SUCCESS',
      ipAddress: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    })
    return { loggedOut: true }
  }

  function me(currentAdmin) {
    return {
      id: currentAdmin.id,
      username: currentAdmin.username,
      displayName: currentAdmin.displayName,
      role: {
        code: currentAdmin.roleCode,
        name: currentAdmin.roleName,
      },
    }
  }

  return { login, logout, me }
}
