import { z } from 'zod'
import { IANAZone } from 'luxon'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8090),
  APP_TIMEZONE: z.string().min(1).default('Asia/Shanghai'),
  CORS_ORIGINS: z
    .string()
    .min(1)
    .default(
      'http://127.0.0.1:5180,http://localhost:5180,http://127.0.0.1:5181,http://localhost:5181',
    ),

  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().min(1).default('ledger_admin'),
  DB_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(50).default(5),

  SESSION_TTL_MINUTES: z.coerce.number().int().min(5).max(43200).default(480),
  LOGIN_MAX_FAILURES: z.coerce.number().int().min(2).max(50).default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
  LOGIN_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().positive().default(15),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
})

export function loadConfig(env = process.env) {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ')
    throw new Error(`环境变量配置错误：${detail}`)
  }
  const value = parsed.data

  if (!IANAZone.isValidZone(value.APP_TIMEZONE)) {
    throw new Error(`环境变量配置错误：APP_TIMEZONE 不是有效的 IANA 时区（${value.APP_TIMEZONE}）`)
  }

  const corsOrigins = value.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  return {
    nodeEnv: value.NODE_ENV,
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
    session: {
      ttlMinutes: value.SESSION_TTL_MINUTES,
    },
    loginLock: {
      maxFailures: value.LOGIN_MAX_FAILURES,
      lockMinutes: value.LOGIN_LOCK_MINUTES,
    },
    rateLimit: {
      windowMs: Math.round(value.LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000),
      limit: value.LOGIN_RATE_LIMIT_MAX,
    },
  }
}
