import jwt from 'jsonwebtoken'

/**
 * JWT 签发与校验（HS256）。
 * payload 只放最小必要信息：sub = 用户主键，account = 登录账号，type = access。
 */
export function createTokenService(jwtConfig) {
  const algorithm = 'HS256'
  const verifyOptions = {
    algorithms: [algorithm],
    issuer: jwtConfig.issuer,
    audience: jwtConfig.audience,
  }

  function signAccessToken(user) {
    const token = jwt.sign(
      { type: 'access', account: user.account },
      jwtConfig.secret,
      {
        algorithm,
        issuer: jwtConfig.issuer,
        audience: jwtConfig.audience,
        subject: String(user.id),
        expiresIn: jwtConfig.expiresIn,
      },
    )
    const decoded = jwt.decode(token)
    if (!decoded || typeof decoded === 'string' || typeof decoded.exp !== 'number') {
      throw new Error('签发的访问令牌缺少过期时间')
    }
    return {
      token,
      expiresAt: new Date(decoded.exp * 1000).toISOString(),
    }
  }

  function verifyAccessToken(token) {
    const payload = jwt.verify(token, jwtConfig.secret, verifyOptions)
    if (
      typeof payload === 'string' ||
      payload.type !== 'access' ||
      typeof payload.sub !== 'string' ||
      !payload.sub
    ) {
      throw new jwt.JsonWebTokenError('invalid access token')
    }
    return {
      userId: payload.sub,
      account: typeof payload.account === 'string' ? payload.account : null,
    }
  }

  return { signAccessToken, verifyAccessToken }
}
