// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import type { AdminInfo } from '@/types/api'

const STORAGE_KEY = 'ledger.admin.session'

const admin: AdminInfo = {
  id: '1',
  username: 'admin',
  displayName: '超级管理员',
  role: { code: 'SUPER_ADMIN', name: '超级管理员' },
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response
}

function futureIso(minutes = 60): string {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString()
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  setActivePinia(createPinia())
  window.sessionStorage.clear()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  vi.useRealTimers()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('auth store', () => {
  it('登录成功后保存会话到 sessionStorage，且不保存密码', async () => {
    const token = 'a'.repeat(64)
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: { token, tokenType: 'Bearer', expiresAt: futureIso(), admin },
      }),
    )
    const auth = useAuthStore()
    const result = await auth.login('  admin  ', 'Admin@123456')

    expect(result.token).toBe(token)
    expect(auth.isLoggedIn).toBe(true)
    expect(auth.token).toBe(token)
    expect(auth.isSuperAdmin).toBe(true)
    expect(auth.canAnalyze).toBe(true)

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:8090/api/admin/auth/login')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({
      username: 'admin',
      password: 'Admin@123456',
    })
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()

    const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null')
    expect(stored.token).toBe(token)
    expect(stored.admin.username).toBe('admin')
    expect(window.sessionStorage.getItem(STORAGE_KEY)).not.toContain('Admin@123456')
  })

  it('登录失败抛出后端错误且不写入会话', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: 'INVALID_CREDENTIALS', message: '用户名或密码错误' } }, 401),
    )
    const auth = useAuthStore()
    await expect(auth.login('admin', 'wrong-password')).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      message: '用户名或密码错误',
    })
    expect(auth.session).toBeNull()
    expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('verifySession 调用 /auth/me 刷新管理员信息并缓存结果', async () => {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ token: 'b'.repeat(64), expiresAt: futureIso(), admin }),
    )
    const viewer = {
      ...admin,
      displayName: '只读成员',
      role: { code: 'VIEWER', name: '查看者' },
    }
    fetchMock.mockResolvedValueOnce(jsonResponse({ data: { admin: viewer } }))
    const auth = useAuthStore()

    await expect(auth.verifySession()).resolves.toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('http://127.0.0.1:8090/api/admin/auth/me')
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${'b'.repeat(64)}`)
    expect(auth.admin?.role.code).toBe('VIEWER')
    expect(auth.isSuperAdmin).toBe(false)
    expect(auth.canAnalyze).toBe(false)

    await expect(auth.verifySession()).resolves.toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('verifySession 遇到 401 时清理会话并返回 false', async () => {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ token: 'c'.repeat(64), expiresAt: futureIso(), admin }),
    )
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: 'UNAUTHORIZED', message: '登录已失效，请重新登录' } }, 401),
    )
    const auth = useAuthStore()
    await expect(auth.verifySession()).resolves.toBe(false)
    expect(auth.session).toBeNull()
    expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('verifySession 遇到网络异常时保留未过期的本地会话', async () => {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ token: 'd'.repeat(64), expiresAt: futureIso(), admin }),
    )
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const auth = useAuthStore()
    await expect(auth.verifySession()).resolves.toBe(true)
    expect(auth.session?.token).toBe('d'.repeat(64))
    expect(window.sessionStorage.getItem(STORAGE_KEY)).not.toBeNull()
  })

  it('启动时丢弃已过期的本地会话', () => {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        token: 'e'.repeat(64),
        expiresAt: new Date(Date.now() - 1000).toISOString(),
        admin,
      }),
    )
    const auth = useAuthStore()
    expect(auth.session).toBeNull()
    expect(auth.isLoggedIn).toBe(false)
    expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('本地会话数据损坏时忽略并清理', () => {
    window.sessionStorage.setItem(STORAGE_KEY, '{not json')
    const auth = useAuthStore()
    expect(auth.session).toBeNull()
  })

  it('logout 调用后端退出接口并清除本地会话；后端失败也清理', async () => {
    const fetchMockLocal = fetchMock
    fetchMockLocal.mockResolvedValueOnce(
      jsonResponse({ data: { token: 'f'.repeat(64), tokenType: 'Bearer', expiresAt: futureIso(), admin } }),
    )
    const auth = useAuthStore()
    await auth.login('admin', 'Admin@123456')

    fetchMockLocal.mockResolvedValueOnce(jsonResponse({ data: { loggedOut: true } }))
    await auth.logout()
    expect(auth.session).toBeNull()
    expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull()
    const logoutCall = fetchMockLocal.mock.calls[1] as [string, RequestInit]
    expect(logoutCall[0]).toBe('http://127.0.0.1:8090/api/admin/auth/logout')
    expect(logoutCall[1].method).toBe('POST')
    expect((logoutCall[1].headers as Record<string, string>).Authorization).toBe(
      `Bearer ${'f'.repeat(64)}`,
    )

    fetchMockLocal.mockResolvedValueOnce(
      jsonResponse({ data: { token: 'g'.repeat(64), tokenType: 'Bearer', expiresAt: futureIso(), admin } }),
    )
    await auth.login('admin', 'Admin@123456')
    fetchMockLocal.mockRejectedValueOnce(new TypeError('network down'))
    await auth.logout()
    expect(auth.session).toBeNull()
  })

  it('patchAdmin 更新当前管理员显示名称并持久化', async () => {
    const fetchMockLocal = fetchMock
    fetchMockLocal.mockResolvedValueOnce(
      jsonResponse({ data: { token: 'h'.repeat(64), tokenType: 'Bearer', expiresAt: futureIso(), admin } }),
    )
    const auth = useAuthStore()
    await auth.login('admin', 'Admin@123456')
    auth.patchAdmin({ displayName: '新名称' })
    expect(auth.admin?.displayName).toBe('新名称')
    const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null')
    expect(stored.admin.displayName).toBe('新名称')
    expect(stored.admin.role.code).toBe('SUPER_ADMIN')
  })
})
