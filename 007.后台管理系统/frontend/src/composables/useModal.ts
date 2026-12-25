import { onBeforeUnmount, watch } from 'vue'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const stack: symbol[] = []
let previousOverflow = ''
let previousPaddingRight = ''

function lockScroll(): void {
  previousOverflow = document.body.style.overflow
  previousPaddingRight = document.body.style.paddingRight
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
  document.body.style.overflow = 'hidden'
  if (scrollbarWidth > 0) {
    document.body.style.paddingRight = `${scrollbarWidth}px`
  }
}

function unlockScroll(): void {
  document.body.style.overflow = previousOverflow
  document.body.style.paddingRight = previousPaddingRight
}

export function getFocusableElements(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute('disabled') &&
      element.getAttribute('aria-hidden') !== 'true' &&
      element.offsetParent !== null,
  )
}

/**
 * 弹层栈：只有最上层弹层响应 Esc；首个弹层打开时锁定页面滚动。
 * 支持最多 200ms 内打开的子弹层。
 */
export function useModalStack(open: () => boolean, onEscape: () => void): void {
  const id = Symbol('modal')
  let active = false

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    if (stack[stack.length - 1] !== id) return
    event.preventDefault()
    event.stopPropagation()
    onEscape()
  }

  const close = () => {
    if (!active) return
    active = false
    const index = stack.indexOf(id)
    if (index !== -1) stack.splice(index, 1)
    window.removeEventListener('keydown', onKeydown, true)
    if (stack.length === 0) unlockScroll()
  }

  watch(
    open,
    (isOpen) => {
      if (isOpen && !active) {
        active = true
        if (stack.length === 0) lockScroll()
        stack.push(id)
        window.addEventListener('keydown', onKeydown, true)
      } else if (!isOpen) {
        close()
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(close)
}

/** 焦点陷阱：Tab / Shift+Tab 在容器内循环 */
export function trapFocus(container: HTMLElement, event: KeyboardEvent): void {
  if (event.key !== 'Tab') return
  const focusable = getFocusableElements(container)
  if (focusable.length === 0) {
    event.preventDefault()
    container.focus()
    return
  }
  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  const active = document.activeElement as HTMLElement | null
  if (event.shiftKey) {
    if (active === first || active === container || !container.contains(active)) {
      event.preventDefault()
      last.focus()
    }
  } else if (active === last) {
    event.preventDefault()
    first.focus()
  }
}
