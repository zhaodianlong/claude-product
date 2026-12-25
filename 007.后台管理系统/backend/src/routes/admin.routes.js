import { Router } from 'express'
import { loginSchema } from '../schemas/auth.schema.js'
import { validateBody } from '../middlewares/validate.js'
import { requestMeta } from '../utils/serialize.js'

export function createAdminApiRouter({
  services,
  requireAdmin,
  requireRole,
  loginRateLimiter,
}) {
  const router = Router()
  const {
    authService,
    dashboardService,
    usersService,
    recordsService,
    categoriesService,
    adminsService,
    auditService,
  } = services

  const superOnly = [requireAdmin, requireRole('SUPER_ADMIN')]
  const analystOrSuper = [requireAdmin, requireRole('ANALYST', 'SUPER_ADMIN')]

  /* ---------------- 认证 ---------------- */
  router.post(
    '/auth/login',
    loginRateLimiter,
    validateBody(loginSchema, '请输入用户名和密码'),
    async (req, res) => {
      const data = await authService.login(req.validated, requestMeta(req))
      res.status(200).json({ data })
    },
  )

  router.post('/auth/logout', requireAdmin, async (req, res) => {
    const data = await authService.logout(req.admin, requestMeta(req))
    res.status(200).json({ data })
  })

  router.get('/auth/me', requireAdmin, (req, res) => {
    res.status(200).json({ data: { admin: authService.me(req.admin) } })
  })

  /* ---------------- 总览 / 统计分析 ---------------- */
  router.get('/dashboard', requireAdmin, async (req, res) => {
    res.status(200).json({ data: await dashboardService.overview(req.query) })
  })

  router.get('/analytics', ...analystOrSuper, async (req, res) => {
    res.status(200).json({ data: await dashboardService.overview(req.query) })
  })

  /* ---------------- 用户 ---------------- */
  router.get('/users', requireAdmin, async (req, res) => {
    res.status(200).json({ data: await usersService.list(req.query) })
  })

  router.get('/users/:id', requireAdmin, async (req, res) => {
    const data = await usersService.detail(req.params.id, req.query)
    res.status(200).json({ data })
  })

  /* ---------------- 账单（只读） ---------------- */
  router.get('/records', requireAdmin, async (req, res) => {
    res.status(200).json({ data: await recordsService.list(req.query) })
  })

  router.get('/records/:userId/:recordId', requireAdmin, async (req, res) => {
    const record = await recordsService.detail(req.params.userId, req.params.recordId)
    res.status(200).json({ data: { record } })
  })

  /* ---------------- 分类使用情况 ---------------- */
  router.get('/category-options', requireAdmin, async (_req, res) => {
    res.status(200).json({ data: await categoriesService.options() })
  })

  router.get('/categories', ...analystOrSuper, async (req, res) => {
    res.status(200).json({ data: await categoriesService.usage(req.query) })
  })

  /* ---------------- 系统管理（仅超级管理员） ---------------- */
  router.get('/admins', ...superOnly, async (_req, res) => {
    res.status(200).json({ data: await adminsService.list() })
  })

  router.post('/admins', ...superOnly, async (req, res) => {
    const admin = await adminsService.create(req.body, req.admin, requestMeta(req))
    res.status(201).json({ data: { admin } })
  })

  router.patch('/admins/:id', ...superOnly, async (req, res) => {
    const admin = await adminsService.update(
      req.params.id,
      req.body,
      req.admin,
      requestMeta(req),
    )
    res.status(200).json({ data: { admin } })
  })

  router.post('/admins/:id/reset-password', ...superOnly, async (req, res) => {
    const data = await adminsService.resetPassword(
      req.params.id,
      req.body,
      req.admin,
      requestMeta(req),
    )
    res.status(200).json({ data })
  })

  router.get('/audit-logs', ...superOnly, async (req, res) => {
    res.status(200).json({ data: await auditService.list(req.query) })
  })

  return router
}
