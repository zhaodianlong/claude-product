import { randomInt } from 'node:crypto'

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** 生成与前端一致的账单业务 ID：r_ + 时间戳 base36 + 6 位随机字符 */
export function generateRecordId(nowMs = Date.now()) {
  let suffix = ''
  for (let i = 0; i < 6; i++) {
    suffix += ALPHABET[randomInt(ALPHABET.length)]
  }
  return `r_${nowMs.toString(36)}${suffix}`
}
