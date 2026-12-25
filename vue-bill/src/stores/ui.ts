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
  const recordSheetOpen = ref(false)
  const recordSheetId = ref<string | null>(null)

  function showToast(text: string, tone: ToastTone = 'success'): void {
    toast.value = { id: ++sequence, text, tone }
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toast.value = null
      toastTimer = undefined
    }, 2000)
  }

  function confirm(options: ConfirmOptions): Promise<boolean> {
    // 同一时间只保留一个确认框；旧的确认框按取消处理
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

  function openRecord(recordId: string | null = null): void {
    recordSheetId.value = recordId
    recordSheetOpen.value = true
  }

  function closeRecord(): void {
    recordSheetOpen.value = false
  }

  return {
    toast,
    confirmState,
    recordSheetOpen,
    recordSheetId,
    showToast,
    confirm,
    resolveConfirm,
    openRecord,
    closeRecord,
  }
})
