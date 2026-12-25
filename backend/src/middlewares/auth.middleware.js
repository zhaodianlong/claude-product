import { HttpError } from '../utils/httpError.js'

const BEARER_PATTERN = /^Bearer\s+(\S+)$/i

/** 校验 Authorization: Bearer <JWT>，通过后把 { userId, account } 挂到 req.auth */
export function createRequireAuth({ tokenService }) {
  return function requireAuth(req, _res, next) {
    const header = req.get('authorization')
    if (!header) {
      next(new HttpError(401, 'UNAUTHORIZED', '请先登录'))
      return
    }

    const match = BEARER_PATTERN.exec(header.trim())
    if (!match) {
      next(new HttpError(401, 'UNAUTHORIZED', '登录凭证格式不正确'))
      return
    }

    try {
      req.auth = tokenService.verifyAccessToken(match[1])
      next()
    } catch (error) {
      const expired = error instanceof Error && error.name === 'TokenExpiredError'
      next(
        new HttpError(
          401,
          'UNAUTHORIZED',
          expired ? '登录已过期，请重新登录' : '登录凭证无效，请重新登录',
        ),
      )
    }
  }
}
