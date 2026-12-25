import 'dotenv/config'
import { hash } from 'bcryptjs'
import { loadConfig } from '../src/config/env.js'
import { createPool } from '../src/db/pool.js'

const config = loadConfig(process.env)
const username = String(process.env.ADMIN_USERNAME ?? '').trim()
const password = String(process.env.ADMIN_PASSWORD ?? '')
const displayName = String(process.env.ADMIN_DISPLAY_NAME ?? '').trim() || null

function fail(message) {
  console.error(`[create-admin] ${message}`)
  process.exit(1)
}

if (username.length < 3 || username.length > 64 || /\s/.test(username)) {
  fail('请通过环境变量 ADMIN_USERNAME 提供 3~64 位、不含空白的用户名')
}
if (password.length < 12 || password.length > 128) {
  fail('请通过环境变量 ADMIN_PASSWORD 提供至少 12 位的密码')
}
if (displayName && displayName.length > 64) {
  fail('ADMIN_DISPLAY_NAME 不能超过 64 个字符')
}

const pool = createPool(config.db)
try {
  const [roleRows] = await pool.execute(
    "SELECT id, code, name FROM admin_roles WHERE code = 'SUPER_ADMIN' LIMIT 1",
  )
  const role = roleRows[0]
  if (!role) fail('未找到 SUPER_ADMIN 角色，请先执行 007.后台管理系统/数据库脚本/admin_mysql.sql')

  const [existing] = await pool.execute(
    'SELECT id FROM admin_users WHERE username = ? LIMIT 1',
    [username],
  )
  if (existing[0]) fail(`管理员用户名已存在：${username}`)

  const passwordHash = await hash(password, 12)
  const [result] = await pool.execute(
    `INSERT INTO admin_users
       (username, password_hash, display_name, role_id, status, password_changed_at)
     VALUES (?, ?, ?, ?, 'ACTIVE', UTC_TIMESTAMP(3))`,
    [username, passwordHash, displayName, role.id],
  )
  console.log(`已创建超级管理员：${username}（id=${result.insertId}，角色=${role.code}）`)
} finally {
  await pool.end()
}
