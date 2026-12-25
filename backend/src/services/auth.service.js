import { compare, hashSync } from 'bcryptjs'
import { HttpError } from '../utils/httpError.js'

/**
 * 用于「账号不存在」分支的等时比较，避免通过响应时间枚举账号是否存在。
 * 只在模块加载时计算一次。
 */
const DUMMY_PASSWORD_HASH = hashSync('ledger-api-dummy-password', 10)

const INVALID_CREDENTIALS_MESSAGE = '账号或密码错误'

export function createAuthService({ pool, tokenService }) {
  async function login({ account, password }) {
    const normalizedAccount = account.trim()

    const [rows] = await pool.execute(
      'SELECT id, account, password_hash FROM users WHERE account = ? LIMIT 1',
      [normalizedAccount],
    )
    const user = rows[0] ?? null

    // 无论账号是否存在都执行一次 bcrypt 比较
    const passwordMatches = await compare(password, user?.password_hash ?? DUMMY_PASSWORD_HASH)
    if (!user || !passwordMatches) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE)
    }

    await pool.execute('UPDATE users SET last_login_at = UTC_TIMESTAMP(3) WHERE id = ?', [user.id])

    const { token, expiresAt } = tokenService.signAccessToken({
      id: String(user.id),
      account: user.account,
    })

    return {
      token,
      tokenType: 'Bearer',
      expiresAt,
      user: {
        id: String(user.id),
        account: user.account,
      },
    }
  }

  async function getCurrentUser(userId) {
    const [rows] = await pool.execute(
      'SELECT id, account, last_login_at FROM users WHERE id = ? LIMIT 1',
      [userId],
    )
    const user = rows[0]
    if (!user) {
      // 令牌有效但用户已被删除
      throw new HttpError(401, 'UNAUTHORIZED', '登录已失效，请重新登录')
    }
    return {
      id: String(user.id),
      account: user.account,
      lastLoginAt: user.last_login_at ? new Date(user.last_login_at).toISOString() : null,
    }
  }

  return { login, getCurrentUser }
}
