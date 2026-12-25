import { rateLimit } from 'express-rate-limit'

/**
 * 登录接口限流：按 IP 统计窗口期内的请求次数，超过后返回 429。
 * 使用默认内存存储，重启后清零；多实例部署时应换成 Redis 等共享存储。
 */
export function createLoginRateLimiter(rateLimitConfig) {
  return rateLimit({
    windowMs: rateLimitConfig.windowMs,
    limit: rateLimitConfig.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: '登录尝试过于频繁，请稍后再试',
        },
      })
    },
  })
}
