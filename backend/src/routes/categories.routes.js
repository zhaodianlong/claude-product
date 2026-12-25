import { Router } from 'express'

export function createCategoriesRouter({ requireAuth, categoryController }) {
  const router = Router()
  router.use(requireAuth)
  router.get('/', categoryController.list)
  return router
}
