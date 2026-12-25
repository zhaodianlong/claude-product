/**
 * Node 22+ 自带实验性的全局 localStorage/sessionStorage，需要启动参数才能使用，
 * 在 happy-dom 测试环境里会遮蔽浏览器的实现。这里补上行为一致的内存 Storage。
 */
function createMemoryStorage(): Storage {
  const data: Record<string, string> = Object.create(null)
  const keys = (): string[] => Object.keys(data)
  return {
    get length(): number {
      return keys().length
    },
    clear(): void {
      for (const key of keys()) delete data[key]
    },
    getItem(key: string): string | null {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key]! : null
    },
    key(index: number): string | null {
      return keys()[index] ?? null
    },
    removeItem(key: string): void {
      delete data[key]
    },
    setItem(key: string, value: string): void {
      data[String(key)] = String(value)
    },
  } as Storage
}

function ensureStorage(name: 'localStorage' | 'sessionStorage'): void {
  if (typeof window === 'undefined') return
  if ((window as unknown as Record<string, unknown>)[name]) return

  const storage = createMemoryStorage()
  Object.defineProperty(window, name, {
    value: storage,
    configurable: true,
    writable: true,
  })
  Object.defineProperty(globalThis, name, {
    value: storage,
    configurable: true,
    writable: true,
  })
}

ensureStorage('localStorage')
ensureStorage('sessionStorage')
