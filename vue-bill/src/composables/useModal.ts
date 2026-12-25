import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue'

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface ModalStackEntry {
  token: symbol
}

const stack: ModalStackEntry[] = []
let savedBodyOverflow = ''

function isTop(token: symbol): boolean {
  return stack.length > 0 && stack[stack.length - 1]!.token === token
}

export interface UseModalOptions {
  onEscape: () => void
  initialFocus?: () => HTMLElement | null
}

/**
 * 弹层通用的焦点陷阱、Esc 关闭、滚动锁定与焦点归还。
 * 支持叠加弹层（例如确认框盖在底部弹层上）：只有最上层响应键盘事件，
 * 全部关闭后才恢复 body 滚动。
 */
export function useModal(
  open: () => boolean,
  panelRef: Ref<HTMLElement | null>,
  options: UseModalOptions,
): void {
  const token = Symbol('modal')
  let lastActive: HTMLElement | null = null
  let listening = false

  function focusableItems(): HTMLElement[] {
    const panel = panelRef.value
    if (!panel) return []
    return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
  }

  function onKeydown(event: KeyboardEvent): void {
    if (!isTop(token)) return

    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      options.onEscape()
      return
    }

    if (event.key !== 'Tab') return
    const panel = panelRef.value
    if (!panel) return
    const items = focusableItems()
    if (items.length === 0) {
      event.preventDefault()
      panel.focus()
      return
    }

    const first = items[0]!
    const last = items[items.length - 1]!
    const active = document.activeElement
    const inside = active instanceof Node && panel.contains(active)

    if (event.shiftKey) {
      if (!inside || active === first) {
        event.preventDefault()
        last.focus()
      }
    } else if (!inside || active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  function activate(): void {
    if (listening) return
    listening = true
    stack.push({ token })
    if (stack.length === 1) {
      savedBodyOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    lastActive = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.addEventListener('keydown', onKeydown, true)

    void nextTick(() => {
      if (!listening) return
      const panel = panelRef.value
      if (!panel) return
      const preferred = options.initialFocus?.()
      const fallback = panel.querySelector<HTMLElement>(FOCUSABLE)
      ;(preferred ?? fallback ?? panel).focus({ preventScroll: false })
    })
  }

  function deactivate(): void {
    if (!listening) return
    listening = false
    document.removeEventListener('keydown', onKeydown, true)
    const index = stack.findIndex((entry) => entry.token === token)
    if (index >= 0) stack.splice(index, 1)
    if (stack.length === 0) {
      document.body.style.overflow = savedBodyOverflow
      savedBodyOverflow = ''
    }
    if (lastActive && document.contains(lastActive)) {
      lastActive.focus({ preventScroll: true })
    }
    lastActive = null
  }

  watch(
    open,
    (isOpen) => {
      if (isOpen) activate()
      else deactivate()
    },
    { immediate: true },
  )

  onBeforeUnmount(deactivate)
}
