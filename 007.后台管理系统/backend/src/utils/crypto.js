import { createHash, randomBytes } from 'node:crypto'

/** 生成 32 字节随机会话令牌（hex 64 位），明文只返回给浏览器 */
export function generateSessionToken() {
  return randomBytes(32).toString('hex')
}

/** 数据库只保存令牌的 SHA-256 小写十六进制摘要 */
export function hashSessionToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}
