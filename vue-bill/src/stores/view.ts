import { ref } from 'vue'
import { defineStore } from 'pinia'
import { currentMonth } from '@/lib/date'

export interface BillsFocus {
  month: string
  date: string
  nonce: number
}

/** 账单页与统计页各自记住月份；从统计页跳到某一天账单时用 pendingBillsFocus 传递目标 */
export const useViewStore = defineStore('view', () => {
  const billsMonth = ref(currentMonth())
  const statsMonth = ref(currentMonth())
  const pendingBillsFocus = ref<BillsFocus | null>(null)
  let nonce = 0

  function requestBillsFocus(month: string, date: string): void {
    billsMonth.value = month
    pendingBillsFocus.value = { month, date, nonce: ++nonce }
  }

  function clearPendingBillsFocus(): void {
    pendingBillsFocus.value = null
  }

  return {
    billsMonth,
    statsMonth,
    pendingBillsFocus,
    requestBillsFocus,
    clearPendingBillsFocus,
  }
})
