export function createStatsController({ statsService }) {
  async function monthly(req, res) {
    const data = await statsService.getMonthlyStats(req.auth.userId, req.query.month)
    res.status(200).json({ data })
  }

  return { monthly }
}
