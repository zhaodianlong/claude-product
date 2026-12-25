export function createHomeController({ recordService }) {
  /** 首页聚合：一次返回月度概览、账单列表、分类与设置，减少前端首屏请求数 */
  async function get(req, res) {
    const userId = req.auth.userId
    const [monthData, categories, settings] = await Promise.all([
      recordService.listRecords(userId, req.query.month),
      recordService.listCategories(userId),
      recordService.getSettings(userId),
    ])
    res.status(200).json({ data: { ...monthData, categories, settings } })
  }

  return { get }
}
