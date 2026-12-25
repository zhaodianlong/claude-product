import { compare, hash } from 'bcryptjs'
import { HttpError } from '../common/httpError.js'
import { requireNumericId } from '../utils/datetime.js'
import { mapAdminRow } from '../utils/serialize.js'
import { withTransaction } from '../utils/transaction.js'

const ADMIN_SELECT = `
  SELECT a.id, a.username, a.display_name, a.status, a.last_login_at, a.last_login_ip,
         a.password_changed_at, a.created_at, a.updated_at,
         r.code AS role_code, r.name AS role_name
    FROM admin_users a
    JOIN admin_roles r ON r.id = a.role_id`

function invalid(message) {
  return new HttpError(400, 'VALIDATION_ERROR', message)
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeUsername(raw) {
  if (typeof raw !== 'string') throw invalid('请输入用户名')
  const username = raw.trim()
  if (username.length < 3 || username.length > 64 || /\s/.test(username)) {
    throw invalid('用户名需为 3 到 64 个不含空白的字符')
  }
  return username
}

function normalizePassword(raw, label = '密码') {
  if (typeof raw !== 'string' || raw.length < 12 || raw.length > 128) {
    throw invalid(`${label}长度需为 12 到 128 位`)
  }
  return raw
}

function normalizeDisplayName(raw) {
  if (raw === undefined) return undefined
  if (raw === null) return null
  if (typeof raw !== 'string') throw invalid('显示名称不正确')
  const value = raw.trim()
  if (!value) return null
  if (value.length > 64) throw invalid('显示名称不能超过 64 个字符')
  return value
}

export function createAdminsService({ pool, auditService }) {
  async function loadAdmin(id, executor = pool) {
    const [rows] = await executor.execute(`${ADMIN_SELECT} WHERE a.id = ? LIMIT 1`, [id])
    return rows[0] ? mapAdminRow(rows[0]) : null
  }

  async function findRoleByCode(code, executor = pool) {
    if (typeof code !== 'string' || !code) return null
    const [rows] = await executor.execute(
      'SELECT id, code, name FROM admin_roles WHERE code = ? LIMIT 1',
      [code],
    )
    return rows[0] ?? null
  }

  async function list() {
    const [adminRows] = await pool.execute(`${ADMIN_SELECT} ORDER BY a.created_at ASC, a.id ASC`)
    const [roleRows] = await pool.execute(
      'SELECT code, name, description FROM admin_roles WHERE is_system = TRUE ORDER BY id ASC',
    )
    return {
      admins: adminRows.map((row) => mapAdminRow(row)),
      roles: roleRows.map((row) => ({
        code: row.code,
        name: row.name,
        description: row.description ?? null,
      })),
    }
  }

  async function create(body, actor, meta = {}) {
    if (!isPlainObject(body)) throw invalid('请求体格式不正确')
    const username = normalizeUsername(body.username)
    const password = normalizePassword(body.password)
    const displayName = normalizeDisplayName(body.displayName) ?? null
    if (typeof body.roleCode !== 'string' || !body.roleCode) throw invalid('请选择角色')

    const role = await findRoleByCode(body.roleCode)
    if (!role) throw invalid('角色不存在')

    const [existing] = await pool.execute(
      'SELECT id FROM admin_users WHERE username = ? LIMIT 1',
      [username],
    )
    if (existing[0]) throw new HttpError(409, 'USERNAME_TAKEN', '用户名已存在')

    const passwordHash = await hash(password, 12)

    let createdId
    try {
      createdId = await withTransaction(pool, async (connection) => {
        const [result] = await connection.execute(
          `INSERT INTO admin_users
             (username, password_hash, display_name, role_id, status, password_changed_at)
           VALUES (?, ?, ?, ?, 'ACTIVE', UTC_TIMESTAMP(3))`,
          [username, passwordHash, displayName, role.id],
        )
        const adminId = String(result.insertId)
        await auditService.write(
          {
            adminUserId: actor.id,
            adminUsername: actor.username,
            action: 'CREATE_ADMIN',
            targetType: 'ADMIN_USER',
            targetId: adminId,
            result: 'SUCCESS',
            ipAddress: meta.ip ?? null,
            userAgent: meta.userAgent ?? null,
            detail: { username, roleCode: role.code, displayName },
          },
          connection,
        )
        return adminId
      })
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') {
        throw new HttpError(409, 'USERNAME_TAKEN', '用户名已存在')
      }
      throw error
    }

    return loadAdmin(createdId)
  }

  async function update(rawId, body, actor, meta = {}) {
    const id = requireNumericId(rawId, '管理员 ID 不正确')
    if (!isPlainObject(body)) throw invalid('请求体格式不正确')

    const [rows] = await pool.execute(
      `SELECT a.id, a.username, a.display_name, a.status, a.role_id,
              r.code AS role_code, r.name AS role_name
         FROM admin_users a
         JOIN admin_roles r ON r.id = a.role_id
        WHERE a.id = ? LIMIT 1`,
      [id],
    )
    const current = rows[0]
    if (!current) throw new HttpError(404, 'NOT_FOUND', '管理员不存在')

    const hasDisplayName = Object.prototype.hasOwnProperty.call(body, 'displayName')
    const hasRole = Object.prototype.hasOwnProperty.call(body, 'roleCode')
    const hasStatus = Object.prototype.hasOwnProperty.call(body, 'status')

    const nextDisplayName = hasDisplayName
      ? normalizeDisplayName(body.displayName)
      : (current.display_name ?? null)

    let nextRoleId = current.role_id
    let nextRoleCode = current.role_code
    if (hasRole) {
      const role = await findRoleByCode(body.roleCode)
      if (!role) throw invalid('角色不存在')
      nextRoleId = role.id
      nextRoleCode = role.code
    }

    let nextStatus = current.status
    if (hasStatus) {
      if (body.status !== 'ACTIVE' && body.status !== 'DISABLED') {
        throw invalid('管理员状态不正确')
      }
      nextStatus = body.status
    }

    const losesActiveSuperAdmin =
      current.role_code === 'SUPER_ADMIN' && current.status === 'ACTIVE'
      && (nextRoleCode !== 'SUPER_ADMIN' || nextStatus !== 'ACTIVE')
    if (losesActiveSuperAdmin) {
      const [countRows] = await pool.execute(
        `SELECT COUNT(*) AS cnt
           FROM admin_users a
           JOIN admin_roles r ON r.id = a.role_id
          WHERE a.status = 'ACTIVE' AND r.code = 'SUPER_ADMIN' AND a.id <> ?`,
        [id],
      )
      if (Number(countRows[0].cnt) === 0) {
        throw new HttpError(409, 'LAST_SUPER_ADMIN', '至少需要保留一名启用状态的超级管理员')
      }
    }

    const changes = {}
    if (nextDisplayName !== (current.display_name ?? null)) changes.displayName = nextDisplayName
    if (nextRoleCode !== current.role_code) changes.roleCode = nextRoleCode
    if (nextStatus !== current.status) changes.status = nextStatus

    await withTransaction(pool, async (connection) => {
      await connection.execute(
        `UPDATE admin_users
            SET display_name = ?, role_id = ?, status = ?, updated_at = UTC_TIMESTAMP(3)
          WHERE id = ?`,
        [nextDisplayName, nextRoleId, nextStatus, id],
      )
      // 禁用账号时立即撤销其全部会话
      if (nextStatus === 'DISABLED') {
        await connection.execute(
          `UPDATE admin_sessions SET revoked_at = UTC_TIMESTAMP(3)
            WHERE admin_user_id = ? AND revoked_at IS NULL`,
          [id],
        )
      }
      await auditService.write(
        {
          adminUserId: actor.id,
          adminUsername: actor.username,
          action: 'UPDATE_ADMIN',
          targetType: 'ADMIN_USER',
          targetId: id,
          result: 'SUCCESS',
          ipAddress: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
          detail: { username: current.username, changes },
        },
        connection,
      )
    })

    return loadAdmin(id)
  }

  async function resetPassword(rawId, body, actor, meta = {}) {
    const id = requireNumericId(rawId, '管理员 ID 不正确')
    if (!isPlainObject(body)) throw invalid('请求体格式不正确')
    const password = normalizePassword(body.newPassword, '新密码')

    const [rows] = await pool.execute('SELECT id, username FROM admin_users WHERE id = ? LIMIT 1', [id])
    const target = rows[0]
    if (!target) throw new HttpError(404, 'NOT_FOUND', '管理员不存在')

    const passwordHash = await hash(password, 12)

    await withTransaction(pool, async (connection) => {
      await connection.execute(
        `UPDATE admin_users
            SET password_hash = ?, password_changed_at = UTC_TIMESTAMP(3),
                failed_login_count = 0, locked_until = NULL, updated_at = UTC_TIMESTAMP(3)
          WHERE id = ?`,
        [passwordHash, id],
      )
      await connection.execute(
        `UPDATE admin_sessions SET revoked_at = UTC_TIMESTAMP(3)
          WHERE admin_user_id = ? AND revoked_at IS NULL`,
        [id],
      )
      await auditService.write(
        {
          adminUserId: actor.id,
          adminUsername: actor.username,
          action: 'RESET_ADMIN_PASSWORD',
          targetType: 'ADMIN_USER',
          targetId: id,
          result: 'SUCCESS',
          ipAddress: meta.ip ?? null,
          userAgent: meta.userAgent ?? null,
          detail: { username: target.username },
        },
        connection,
      )
    })

    return { id }
  }

  async function verifyPassword(adminId, password) {
    const [rows] = await pool.execute(
      'SELECT password_hash FROM admin_users WHERE id = ? LIMIT 1',
      [adminId],
    )
    if (!rows[0]) return false
    return compare(password, rows[0].password_hash)
  }

  return { list, create, update, resetPassword, verifyPassword }
}
