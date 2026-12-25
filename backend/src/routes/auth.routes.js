import { Router } from 'express'
import { loginSchema } from '../schemas/auth.schema.js'
import { validateBody } from '../middlewares/validate.middleware.js'

export function createAuthRouter({ authController, requireAuth, loginRateLimiter }) {
  const router = Router()

  // 登录相关响应包含令牌或用户信息，禁止浏览器和代理缓存
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  router.post(
    '/login',
    loginRateLimiter,
    validateBody(loginSchema, '请输入有效的账号和密码'),
    authController.login,
  )
  router.get('/me', requireAuth, authController.me)

  return router
}
