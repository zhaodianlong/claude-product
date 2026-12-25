import { Router } from 'express'

export function createSettingsRouter({ requireAuth, settingsController }) {
  const router = Router()
  router.use(requireAuth)
  router.get('/', settingsController.get)
  return router
}
