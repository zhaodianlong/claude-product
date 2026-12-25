export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

type QueryValue = string | number | undefined | null

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string | null
  query?: Record<string, QueryValue>
}

let unauthorizedHandler: (() => void) | null = null

/** 登录态失效时的全局回调（在 main.ts 中注册，避免 api 直接依赖 router/store） */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8090').replace(
  /\/+$/,
  '',
)
const REQUEST_TIMEOUT_MS = 15_000

function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

/** 统一后台接口请求：Bearer 会话令牌、超时、错误归一化，并解包 { data } */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  try {
    let response: Response
    try {
      response = await fetch(`${API_BASE_URL}${path}${buildQuery(options.query)}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new ApiError(0, 'TIMEOUT', '请求超时，请稍后重试')
      }
      throw new ApiError(0, 'NETWORK_ERROR', '无法连接后台服务，请检查网络后重试')
    }

    let payload: unknown = null
    try {
      payload = await response.json()
    } catch {
      payload = null
    }

    if (!response.ok) {
      const body = payload as { error?: { code?: unknown; message?: unknown } } | null
      const code = typeof body?.error?.code === 'string' ? body.error.code : 'REQUEST_FAILED'
      const message =
        typeof body?.error?.message === 'string' ? body.error.message : '请求失败，请稍后重试'
      if ((response.status === 401 || response.status === 403) && options.token) {
        if (response.status === 401) unauthorizedHandler?.()
      }
      throw new ApiError(response.status, code, message)
    }

    if (!payload || typeof payload !== 'object' || !('data' in payload)) {
      throw new ApiError(response.status, 'INVALID_RESPONSE', '服务器返回了无法识别的数据')
    }
    return (payload as { data: T }).data
  } finally {
    clearTimeout(timer)
  }
}
