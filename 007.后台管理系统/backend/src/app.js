import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { createAuditService } from './services/audit.service.js'
import { createAuthService } from './services/auth.service.js'
import { createDashboardService } from './services/dashboard.service.js'
import { createUsersService } from './services/users.service.js'
import { createRecordsService } from './services/records.service.js'
import { createCategoriesService } from './services/categories.service.js'
import { createAdminsService } from './services/admins.service.js'
import { createRequireAdmin, requireRole } from './middlewares/auth.js'
import { createLoginRateLimiter } from './middlewares/rateLimit.js'
import { createAdminApiRouter } from './routes/admin.routes.js'
import { errorHandler, notFoundHandler } from './middlewares/error.js'

export function createApp({ config, pool }) {
  const app = express()

  const auditService = createAuditService({ pool, timezone: config.timezone })
  const authService = createAuthService({ pool, config, auditService })
  const dashboardService = createDashboardService({ pool, timezone: config.timezone })
  const usersService = createUsersService({ pool, timezone: config.timezone })
  const recordsService = createRecordsService({ pool, timezone: config.timezone })
  const categoriesService = createCategoriesService({ pool, timezone: config.timezone })
  const adminsService = createAdminsService({ pool, auditService })

  const requireAdmin = createRequireAdmin({ pool })
  const loginRateLimiter = createLoginRateLimiter(config.rateLimit)

  app.disable('x-powered-by')
  app.use(helmet())
  app.use(
    cors({
      origin: config.corsOrigins.includes('*') ? '*' : config.corsOrigins,
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
      maxAge: 600,
    }),
  )
  app.use(express.json({ limit: '20kb' }))

  app.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1')
      res.status(200).json({ status: 'ok', database: 'up' })
    } catch {
      res.status(503).json({ status: 'error', database: 'down' })
    }
  })

  // 后台所有 /api/admin 响应都是管理员私有数据，禁止缓存
  app.use('/api/admin', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  app.use(
    '/api/admin',
    createAdminApiRouter({
      services: {
        authService,
        dashboardService,
        usersService,
        recordsService,
        categoriesService,
        adminsService,
        auditService,
      },
      requireAdmin,
      requireRole,
      loginRateLimiter,
    }),
  )

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
