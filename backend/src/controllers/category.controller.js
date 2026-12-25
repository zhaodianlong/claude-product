export function createCategoryController({ recordService }) {
  async function list(req, res) {
    const categories = await recordService.listCategories(req.auth.userId)
    res.status(200).json({ data: { categories } })
  }

  return { list }
}
