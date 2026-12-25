import { z } from 'zod'
import { isValidTimeZone } from '../utils/datetime.js'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  // 业务日期、月份与“今天”的判断统一使用该时区（IANA 时区名）
  APP_TIMEZONE: z.string().min(1).default('Asia/Shanghai'),
  CORS_ORIGINS: z
    .string()
    .min(1, 'CORS_ORIGINS 不能为空')
    .default(
      'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:5179,http://localhost:5179',
    ),

  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1, 'DB_USER 不能为空'),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().min(1).default('ledger'),
  DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(100).default(10),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET 至少需要 32 个字符'),
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^[1-9]\d*(ms|s|m|h|d|w|y)?$/, 'JWT_EXPIRES_IN 格式应类似 7d、12h、3600')
    .default('7d'),
  JWT_ISSUER: z.string().min(1).default('ledger-api'),
  JWT_AUDIENCE: z.string().min(1).default('ledger-web'),

  LOGIN_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().positive().default(15),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
})

/**
 * 读取并校验环境变量；配置错误时在启动阶段直接报错，而不是运行到一半才失败。
 */
export function loadConfig(env = process.env) {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ')
    throw new Error(`环境变量配置错误：${detail}`)
  }

  const value = parsed.data
  if (!isValidTimeZone(value.APP_TIMEZONE)) {
    throw new Error(
      `环境变量配置错误：APP_TIMEZONE: 不是有效的 IANA 时区（当前值：${value.APP_TIMEZONE}）`,
    )
  }
  const corsOrigins = value.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  return {
    nodeEnv: value.NODE_ENV,
    isProduction: value.NODE_ENV === 'production',
    host: value.HOST,
    port: value.PORT,
    timezone: value.APP_TIMEZONE,
    corsOrigins,
    db: {
      host: value.DB_HOST,
      port: value.DB_PORT,
      user: value.DB_USER,
      password: value.DB_PASSWORD,
      database: value.DB_NAME,
      connectionLimit: value.DB_CONNECTION_LIMIT,
    },
    jwt: {
      secret: value.JWT_SECRET,
      expiresIn: value.JWT_EXPIRES_IN,
      issuer: value.JWT_ISSUER,
      audience: value.JWT_AUDIENCE,
    },
    rateLimit: {
      windowMs: Math.round(value.LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000),
      limit: value.LOGIN_RATE_LIMIT_MAX,
    },
  }
}
