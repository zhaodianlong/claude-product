import { ref } from 'vue'
import { defineStore } from 'pinia'

export type ToastTone = 'success' | 'danger'

export interface ToastState {
  id: number
  text: string
  tone: ToastTone
}

export interface ConfirmOptions {
  title: string
  description?: string
  okText?: string
  cancelText?: string
  danger?: boolean
}

export interface ConfirmState {
  id: number
  title: string
  description: string
  okText: string
  cancelText: string
  danger: boolean
}

let sequence = 0
let toastTimer: ReturnType<typeof setTimeout> | undefined
let confirmResolver: ((ok: boolean) => void) | null = null

export const useUiStore = defineStore('ui', () => {
  const toast = ref<ToastState | null>(null)
  const confirmState = ref<ConfirmState | null>(null)

  function showToast(text: string, tone: ToastTone = 'success'): void {
    toast.value = { id: ++sequence, text, tone }
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toast.value = null
      toastTimer = undefined
    }, 2600)
  }

  function confirm(options: ConfirmOptions): Promise<boolean> {
    if (confirmResolver) {
      const previous = confirmResolver
      confirmResolver = null
      previous(false)
    }
    confirmState.value = {
      id: ++sequence,
      title: options.title,
      description: options.description ?? '',
      okText: options.okText ?? '确定',
      cancelText: options.cancelText ?? '取消',
      danger: options.danger ?? false,
    }
    return new Promise<boolean>((resolve) => {
      confirmResolver = resolve
    })
  }

  function resolveConfirm(ok: boolean): void {
    const resolve = confirmResolver
    confirmResolver = null
    confirmState.value = null
    resolve?.(ok)
  }

  return { toast, confirmState, showToast, confirm, resolveConfirm }
})
