import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { createTokenService } from './utils/token.js'
import { createAuthService } from './services/auth.service.js'
import { createRecordService } from './services/record.service.js'
import { createStatsService } from './services/stats.service.js'
import { createAuthController } from './controllers/auth.controller.js'
import { createCategoryController } from './controllers/category.controller.js'
import { createSettingsController } from './controllers/settings.controller.js'
import { createRecordController } from './controllers/record.controller.js'
import { createStatsController } from './controllers/stats.controller.js'
import { createHomeController } from './controllers/home.controller.js'
import { createRequireAuth } from './middlewares/auth.middleware.js'
import { createLoginRateLimiter } from './middlewares/rateLimit.middleware.js'
import { createAuthRouter } from './routes/auth.routes.js'
import { createCategoriesRouter } from './routes/categories.routes.js'
import { createSettingsRouter } from './routes/settings.routes.js'
import { createRecordsRouter } from './routes/records.routes.js'
import { createStatsRouter } from './routes/stats.routes.js'
import { createHomeRouter } from './routes/home.routes.js'
import { errorHandler, notFoundHandler } from './middlewares/error.middleware.js'

/**
 * 组装 Express 应用。依赖通过参数传入，便于在测试里替换配置或连接池。
 */
export function createApp({ config, pool }) {
  const app = express()

  const tokenService = createTokenService(config.jwt)
  const authService = createAuthService({ pool, tokenService })
  const recordService = createRecordService({ pool, timezone: config.timezone })
  const statsService = createStatsService({ pool, timezone: config.timezone })

  const authController = createAuthController({ authService })
  const categoryController = createCategoryController({ recordService })
  const settingsController = createSettingsController({ recordService })
  const recordController = createRecordController({ recordService })
  const statsController = createStatsController({ statsService })
  const homeController = createHomeController({ recordService })

  const requireAuth = createRequireAuth({ tokenService })
  const loginRateLimiter = createLoginRateLimiter(config.rateLimit)

  app.disable('x-powered-by')
  app.use(helmet())
  app.use(
    cors({
      origin: config.corsOrigins.includes('*') ? '*' : config.corsOrigins,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      maxAge: 600,
    }),
  )
  app.use(express.json({ limit: '10kb' }))

  app.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1')
      res.status(200).json({ status: 'ok', database: 'up' })
    } catch {
      res.status(503).json({ status: 'error', database: 'down' })
    }
  })

  // 所有业务接口返回的都是用户私有数据（令牌、账单、统计），禁止浏览器和代理缓存
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  app.use(
    '/api/auth',
    createAuthRouter({ authController, requireAuth, loginRateLimiter }),
  )
  app.use(
    '/api/categories',
    createCategoriesRouter({ requireAuth, categoryController }),
  )
  app.use('/api/settings', createSettingsRouter({ requireAuth, settingsController }))
  app.use('/api/home', createHomeRouter({ requireAuth, homeController }))
  app.use('/api/records', createRecordsRouter({ requireAuth, recordController }))
  app.use('/api/stats', createStatsRouter({ requireAuth, statsController }))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
