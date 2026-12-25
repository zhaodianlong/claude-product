import { Router } from 'express'

export function createRecordsRouter({ requireAuth, recordController }) {
  const router = Router()
  router.use(requireAuth)

  router.get('/', recordController.list)
  router.post('/', recordController.create)
  router.get('/:id', recordController.get)
  router.put('/:id', recordController.update)
  router.delete('/:id', recordController.remove)

  return router
}
