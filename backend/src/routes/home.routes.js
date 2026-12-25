import { Router } from 'express'

export function createHomeRouter({ requireAuth, homeController }) {
  const router = Router()
  router.use(requireAuth)
  router.get('/', homeController.get)
  return router
}
