// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError, fetchMeRequest, loginRequest, type LoginResult } from '@/lib/api'
import { SESSION_KEY } from '@/constants/ledger'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...actual,
    loginRequest: vi.fn(),
    fetchMeRequest: vi.fn(),
  }
})

const mockLogin = vi.mocked(loginRequest)
const mockFetchMe = vi.mocked(fetchMeRequest)

const futureIso = (): string => new Date(Date.now() + 60 * 60 * 1000).toISOString()

function makeLoginResult(overrides: Partial<LoginResult> = {}): LoginResult {
  return {
    token: 'jwt-token',
    tokenType: 'Bearer',
    expiresAt: futureIso(),
    user: { id: '1', account: 'demo' },
    ...overrides,
  }
}

function seedSession(expiresAt: string = futureIso()): void {
  window.sessionStorage.setItem(
    SESSION_KEY,
    JSON.stringify({
      token: 'jwt-token',
      expiresAt,
      user: { id: '1', account: 'demo' },
    }),
  )
}

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('auth store（接入后端登录）', () => {
  it('登录成功后保存 token 与用户信息到 sessionStorage，不保存密码', async () => {
    const result = makeLoginResult()
    mockLogin.mockResolvedValue(result)
    const auth = useAuthStore()
    expect(auth.isLoggedIn).toBe(false)

    const user = await auth.login('  demo  ', 'secret123')

    expect(mockLogin).toHaveBeenCalledWith('demo', 'secret123')
    expect(user).toEqual(result.user)
    expect(auth.isLoggedIn).toBe(true)
    expect(auth.account).toBe('demo')
    expect(auth.token).toBe('jwt-token')

    const raw = window.sessionStorage.getItem(SESSION_KEY) ?? ''
    expect(JSON.parse(raw)).toEqual({
      token: 'jwt-token',
      expiresAt: result.expiresAt,
      user: result.user,
    })
    expect(raw.toLowerCase()).not.toContain('secret123')
  })

  it('登录失败时抛出后端错误且不保存会话', async () => {
    mockLogin.mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', '账号或密码错误'))
    const auth = useAuthStore()

    await expect(auth.login('demo', 'wrong')).rejects.toThrow('账号或密码错误')
    expect(auth.isLoggedIn).toBe(false)
    expect(auth.account).toBeNull()
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('刷新后从 sessionStorage 恢复会话，并清理旧版 localStorage 会话', () => {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ account: '旧账号' }))
    seedSession()
    setActivePinia(createPinia())

    const auth = useAuthStore()
    expect(auth.isLoggedIn).toBe(true)
    expect(auth.account).toBe('demo')
    expect(window.localStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('忽略格式错误或已过期的本地会话', () => {
    window.sessionStorage.setItem(SESSION_KEY, '{bad')
    const auth = useAuthStore()
    expect(auth.isLoggedIn).toBe(false)
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()

    window.sessionStorage.clear()
    seedSession(new Date(Date.now() - 1000).toISOString())
    setActivePinia(createPinia())
    const expiredAuth = useAuthStore()
    expect(expiredAuth.isLoggedIn).toBe(false)
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('verifySession 调用 /me 校验一次并同步最新用户信息', async () => {
    seedSession()
    setActivePinia(createPinia())
    mockFetchMe.mockResolvedValue({
      id: '1',
      account: 'Demo',
      lastLoginAt: '2026-12-25T03:31:40.562Z',
    })
    const auth = useAuthStore()

    expect(await auth.verifySession()).toBe(true)
    expect(mockFetchMe).toHaveBeenCalledWith('jwt-token')
    expect(auth.account).toBe('Demo')
    const saved = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) ?? 'null')
    expect(saved.user.account).toBe('Demo')
    expect(saved.user.lastLoginAt).toBe('2026-12-25T03:31:40.562Z')

    // 同一次页面会话内不重复请求
    expect(await auth.verifySession()).toBe(true)
    expect(mockFetchMe).toHaveBeenCalledTimes(1)
  })

  it('verifySession 收到 401 时清除失效会话', async () => {
    seedSession()
    setActivePinia(createPinia())
    mockFetchMe.mockRejectedValue(new ApiError(401, 'UNAUTHORIZED', '登录已失效，请重新登录'))
    const auth = useAuthStore()

    expect(await auth.verifySession()).toBe(false)
    expect(auth.isLoggedIn).toBe(false)
    expect(auth.account).toBeNull()
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })

  it('verifySession 遇到网络异常时保留未过期会话', async () => {
    seedSession()
    setActivePinia(createPinia())
    mockFetchMe.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', '无法连接服务器'))
    const auth = useAuthStore()

    expect(await auth.verifySession()).toBe(true)
    expect(auth.isLoggedIn).toBe(true)
    expect(window.sessionStorage.getItem(SESSION_KEY)).not.toBeNull()
  })

  it('logout 清除内存与会话存储', async () => {
    seedSession()
    setActivePinia(createPinia())
    const auth = useAuthStore()
    expect(auth.isLoggedIn).toBe(true)

    auth.logout()
    expect(auth.isLoggedIn).toBe(false)
    expect(auth.account).toBeNull()
    expect(window.sessionStorage.getItem(SESSION_KEY)).toBeNull()
  })
})

describe('ui store', () => {
  it('keeps one toast at a time and clears it after 2 seconds', () => {
    vi.useFakeTimers()
    const ui = useUiStore()
    ui.showToast('第一条')
    ui.showToast('第二条', 'danger')
    expect(ui.toast?.text).toBe('第二条')
    expect(ui.toast?.tone).toBe('danger')
    vi.advanceTimersByTime(1999)
    expect(ui.toast).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(ui.toast).toBeNull()
    vi.useRealTimers()
  })

  it('resolves confirm promises and cancels an older pending confirm', async () => {
    const ui = useUiStore()
    const first = ui.confirm({ title: '第一次' })
    const second = ui.confirm({ title: '第二次', danger: true })
    await expect(first).resolves.toBe(false)
    expect(ui.confirmState).toMatchObject({ title: '第二次', okText: '确定', danger: true })

    ui.resolveConfirm(true)
    await expect(second).resolves.toBe(true)
    expect(ui.confirmState).toBeNull()
  })

  it('opens add/edit record sheets and closes them', () => {
    const ui = useUiStore()
    ui.openRecord()
    expect(ui.recordSheetOpen).toBe(true)
    expect(ui.recordSheetId).toBeNull()
    ui.closeRecord()
    expect(ui.recordSheetOpen).toBe(false)

    ui.openRecord('r_1')
    expect(ui.recordSheetId).toBe('r_1')
  })
})
