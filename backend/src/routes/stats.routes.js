import { Router } from 'express'

export function createStatsRouter({ requireAuth, statsController }) {
  const router = Router()
  router.use(requireAuth)
  router.get('/', statsController.monthly)
  return router
}
