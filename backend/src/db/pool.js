import mysql from 'mysql2/promise'

/**
 * 创建 MySQL 连接池。
 * - 所有 DATETIME 按 UTC 读写（与数据库脚本的约定一致）
 * - BIGINT 以字符串返回，避免超出 JS 安全整数范围时丢精度
 */
export function createPool(dbConfig) {
  return mysql.createPool({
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
}
