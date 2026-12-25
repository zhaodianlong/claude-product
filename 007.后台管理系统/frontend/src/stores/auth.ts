import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ApiError, apiRequest } from '@/lib/api'
import type { AdminInfo, LoginResult } from '@/types/api'

const STORAGE_KEY = 'ledger.admin.session'

interface StoredSession {
  token: string
  expiresAt: string
  admin: AdminInfo
}

function isStoredSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<StoredSession>
  return (
    typeof candidate.token === 'string' &&
    candidate.token.length > 0 &&
    typeof candidate.expiresAt === 'string' &&
    !Number.isNaN(Date.parse(candidate.expiresAt)) &&
    typeof candidate.admin?.id === 'string' &&
    typeof candidate.admin?.username === 'string' &&
    typeof candidate.admin?.role?.code === 'string'
  )
}

function readSession(): StoredSession | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isStoredSession(parsed) || Date.parse(parsed.expiresAt) <= Date.now()) {
      window.sessionStorage.removeItem(STORAGE_KEY)
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export const useAuthStore = defineStore('auth', () => {
  const session = ref<StoredSession | null>(readSession())
  const verified = ref(false)
  let verifyPromise: Promise<boolean> | null = null

  const isLoggedIn = computed(
    () => session.value !== null && Date.parse(session.value.expiresAt) > Date.now(),
  )
  const token = computed(() => session.value?.token ?? null)
  const admin = computed(() => session.value?.admin ?? null)
  const roleCode = computed(() => session.value?.admin.role.code ?? null)
  const isSuperAdmin = computed(() => roleCode.value === 'SUPER_ADMIN')
  const canAnalyze = computed(
    () => roleCode.value === 'SUPER_ADMIN' || roleCode.value === 'ANALYST',
  )

  function persist(next: StoredSession): void {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* 存储不可用时仅保留内存会话 */
    }
  }

  function clearSession(): void {
    session.value = null
    verified.value = false
    try {
      window.sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      /* ignore */
    }
  }

  async function login(username: string, password: string): Promise<LoginResult> {
    const result = await apiRequest<LoginResult>('/api/admin/auth/login', {
      method: 'POST',
      body: { username: username.trim(), password },
    })
    const next: StoredSession = {
      token: result.token,
      expiresAt: result.expiresAt,
      admin: result.admin,
    }
    session.value = next
    verified.value = true
    persist(next)
    return result
  }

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
        const data = await apiRequest<{ admin: AdminInfo }>('/api/admin/auth/me', {
          token: tokenAtStart,
        })
        if (!session.value || session.value.token !== tokenAtStart) return false
        const next: StoredSession = { ...session.value, admin: data.admin }
        session.value = next
        persist(next)
        verified.value = true
        return true
      } catch (error) {
        if (!session.value || session.value.token !== tokenAtStart) return false
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clearSession()
          return false
        }
        // 网络异常时保留未过期的本地会话
        verified.value = true
        return true
      } finally {
        verifyPromise = null
      }
    })()
    return verifyPromise
  }

  /** 仅用于更新当前登录管理员自己的展示信息（如超级管理员修改了自己的显示名称） */
  function patchAdmin(patch: Partial<AdminInfo>): void {
    if (!session.value) return
    const next: StoredSession = {
      ...session.value,
      admin: {
        ...session.value.admin,
        ...patch,
        role: patch.role ?? session.value.admin.role,
      },
    }
    session.value = next
    persist(next)
  }

  async function logout(): Promise<void> {
    const current = session.value
    if (current) {
      try {
        await apiRequest('/api/admin/auth/logout', { method: 'POST', token: current.token })
      } catch {
        /* 即使后端不可达也清除本地会话 */
      }
    }
    clearSession()
  }

  return {
    session,
    isLoggedIn,
    token,
    admin,
    roleCode,
    isSuperAdmin,
    canAnalyze,
    login,
    logout,
    verifySession,
    clearSession,
    patchAdmin,
  }
})
