export function createAuthController({ authService }) {
  async function login(req, res) {
    const data = await authService.login(req.validated)
    res.status(200).json({ data })
  }

  async function me(req, res) {
    const user = await authService.getCurrentUser(req.auth.userId)
    res.status(200).json({ data: { user } })
  }

  return { login, me }
}
