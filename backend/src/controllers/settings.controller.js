export function createSettingsController({ recordService }) {
  async function get(req, res) {
    const settings = await recordService.getSettings(req.auth.userId)
    res.status(200).json({ data: { settings } })
  }

  return { get }
}
