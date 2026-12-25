import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { SESSION_KEY } from '@/constants/ledger'
import { ApiError, fetchMeRequest, loginRequest, type AuthUser } from '@/lib/api'

interface StoredSession {
  token: string
  expiresAt: string
  user: AuthUser
}

function isStoredSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<StoredSession>
  return (
    typeof candidate.token === 'string' &&
    candidate.token.length > 0 &&
    typeof candidate.expiresAt === 'string' &&
    !Number.isNaN(Date.parse(candidate.expiresAt)) &&
    typeof candidate.user?.id === 'string' &&
    typeof candidate.user?.account === 'string' &&
    candidate.user.account.length > 0
  )
}

function readSession(): StoredSession | null {
  let raw: string | null = null
  try {
    raw = window.sessionStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isStoredSession(parsed) || Date.parse(parsed.expiresAt) <= Date.now()) {
      removeStoredSession()
      return null
    }
    return parsed
  } catch {
    removeStoredSession()
    return null
  }
}

function persistSession(session: StoredSession): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  } catch {
    /* 存储不可用时仅保留内存中的登录态 */
  }
}

function removeStoredSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY)
    // 清理旧版本“本地演示登录”可能留下的 localStorage 会话
    window.localStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }
}

/**
 * 真实登录态：token 保存在 sessionStorage（关闭标签页即失效），
 * 只保存后端返回的令牌与用户信息，不保存密码。
 */
export const useAuthStore = defineStore('auth', () => {
  const session = ref<StoredSession | null>(readSession())
  const verified = ref(false)
  let verifyPromise: Promise<boolean> | null = null

  const isLoggedIn = computed(
    () => session.value !== null && Date.parse(session.value.expiresAt) > Date.now(),
  )
  const account = computed(() => session.value?.user.account ?? null)
  const user = computed(() => session.value?.user ?? null)
  const token = computed(() => session.value?.token ?? null)

  function clearSession(): void {
    session.value = null
    verified.value = false
    removeStoredSession()
  }

  async function login(accountInput: string, password: string): Promise<AuthUser> {
    const result = await loginRequest(accountInput.trim(), password)
    const next: StoredSession = {
      token: result.token,
      expiresAt: result.expiresAt,
      user: result.user,
    }
    session.value = next
    verified.value = true
    persistSession(next)
    return result.user
  }

  /**
   * 用 /api/auth/me 校验当前令牌（每次页面加载最多请求一次）。
   * - 401/403：清除本地会话，返回 false；
   * - 网络异常/服务暂不可用：保留未过期的本地会话，本地账单仍可访问。
   */
  async function verifySession(): Promise<boolean> {
    const current = session.value
    if (!current) return false
    if (Date.parse(current.expiresAt) <= Date.now()) {
      clearSession()
      return false
    }
    if (verified.value) return true
    if (verifyPromise) return verifyPromise

    const tokenAtStart = current.token
    verifyPromise = (async () => {
      try {
        const freshUser = await fetchMeRequest(tokenAtStart)
        // 请求期间如果已经退出或切换了账号，丢弃这次校验结果
        if (!session.value || session.value.token !== tokenAtStart) return false
        const next: StoredSession = { ...session.value, user: freshUser }
        session.value = next
        persistSession(next)
        verified.value = true
        return true
      } catch (error) {
        if (!session.value || session.value.token !== tokenAtStart) return false
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clearSession()
          return false
        }
        verified.value = true
        return true
      } finally {
        verifyPromise = null
      }
    })()
    return verifyPromise
  }

  function logout(): void {
    clearSession()
  }

  // 清理旧版本本地演示登录留下的会话
  try {
    window.localStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore */
  }

  return { session, isLoggedIn, account, user, token, login, logout, verifySession }
})
