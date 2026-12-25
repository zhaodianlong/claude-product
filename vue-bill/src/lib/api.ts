export interface AuthUser {
  id: string
  account: string
  lastLoginAt?: string | null
}

export interface LoginResult {
  token: string
  tokenType: string
  expiresAt: string
  user: AuthUser
}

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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8080').replace(
  /\/+$/,
  '',
)
const REQUEST_TIMEOUT_MS = 10_000

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  token?: string
}

/** 统一的 JSON 请求封装：自动带 Bearer token、超时、错误归一化，并解包 { data } */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (options.token) headers.Authorization = `Bearer ${options.token}`

  try {
    let response: Response
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new ApiError(0, 'TIMEOUT', '请求超时，请稍后重试')
      }
      throw new ApiError(0, 'NETWORK_ERROR', '无法连接服务器，请检查网络后重试')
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

export function loginRequest(account: string, password: string): Promise<LoginResult> {
  return apiRequest<LoginResult>('/api/auth/login', {
    method: 'POST',
    body: { account, password },
  })
}

export async function fetchMeRequest(token: string): Promise<AuthUser> {
  const data = await apiRequest<{ user: AuthUser }>('/api/auth/me', { token })
  return data.user
}
