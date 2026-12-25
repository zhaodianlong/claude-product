import mysql from 'mysql2/promise'

/**
 * 后台服务连接 ledger_admin 库：
 * - 只查询 v_ledger_* 只读视图与 admin_* 表，不直接访问 ledger 库；
 * - DATETIME 按 UTC 读写，BIGINT 以字符串返回避免精度丢失。
 */
export function createPool(dbConfig) {
  const pool = mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbConfig.database,
    waitForConnections: true,
    connectionLimit: dbConfig.connectionLimit,
    queueLimit: 0,
    charset: 'UTF8MB4_GENERAL_CI',
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: true,
    enableKeepAlive: true,
  })

  // 每个新连接都固定会话时区为 UTC，保证 DEFAULT CURRENT_TIMESTAMP(3) 与
  // JS Date 参数（expires_at / locked_until 等）都按 UTC 解释，避免 +8 时区下
  // expires_at < created_at 之类的比较出错。
  pool.pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+00:00'", (error) => {
      if (error) console.error('[admin-backend] 设置会话时区失败：', error.message)
    })
  })

  return pool
}
