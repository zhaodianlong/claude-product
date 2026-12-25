/** Unicode 码点数量（用于中文 / emoji 字数限制） */
export function codePoints(value: string | null | undefined): number {
  return Array.from(String(value ?? '')).length
}

/** 按码点截断，避免把 emoji 截成半个 */
export function truncateCodePoints(value: string, max: number): string {
  const chars = Array.from(value)
  return chars.length <= max ? value : chars.slice(0, max).join('')
}

const UID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789'

export function uid(prefix: string): string {
  let random = ''
  for (let i = 0; i < 6; i++) {
    random += UID_CHARS.charAt(Math.floor(Math.random() * UID_CHARS.length))
  }
  return `${prefix}${Date.now().toString(36)}${random}`
}
