export function toIso(value) {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export function toNumber(value, fallback = 0) {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

/** records 视图行 → API 账单对象 */
export function mapRecordRow(row) {
  return {
    userId: row.user_id == null ? null : String(row.user_id),
    account: row.account ?? null,
    id: row.id,
    amount: toNumber(row.amount),
    categoryId: row.category_id,
    categoryName: row.category_name ?? null,
    categoryIcon: row.category_icon ?? null,
    categoryColor: row.category_color ?? null,
    spendDate: row.spend_date,
    recordTime: row.record_time ?? null,
    note: row.note ?? '',
    payment: row.payment ?? null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

export function mapUserRow(row) {
  return {
    id: String(row.id),
    account: row.account,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    lastLoginAt: toIso(row.last_login_at),
  }
}

export function mapAdminRow(row) {
  return {
    id: String(row.id),
    username: row.username,
    displayName: row.display_name ?? null,
    role: {
      code: row.role_code,
      name: row.role_name,
    },
    status: row.status,
    lastLoginAt: toIso(row.last_login_at),
    lastLoginIp: row.last_login_ip ?? null,
    passwordChangedAt: toIso(row.password_changed_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  }
}

export function requestMeta(req) {
  let ip = req.ip || req.socket?.remoteAddress || null
  if (ip && ip.startsWith('::ffff:')) ip = ip.slice(7)
  if (ip && ip.length > 45) ip = ip.slice(0, 45)
  const userAgent = typeof req.get('user-agent') === 'string' ? req.get('user-agent').slice(0, 255) : null
  return { ip, userAgent }
}
