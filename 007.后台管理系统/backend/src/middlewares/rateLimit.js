import { rateLimit } from 'express-rate-limit'

/** 登录接口按 IP 限流；默认内存存储，多实例部署时应改用共享存储 */
export function createLoginRateLimiter(rateLimitConfig) {
  return rateLimit({
    windowMs: rateLimitConfig.windowMs,
    limit: rateLimitConfig.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        error: { code: 'TOO_MANY_REQUESTS', message: '登录尝试过于频繁，请稍后再试' },
      })
    },
  })
}
