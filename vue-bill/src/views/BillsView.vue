<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import MonthNav from '@/components/common/MonthNav.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import AppIcon from '@/components/common/AppIcon.vue'
import CategoryAvatar from '@/components/common/CategoryAvatar.vue'
import { formatGroupDate, formatMonth, todayStr } from '@/lib/date'
import { formatMoney } from '@/lib/money'
import { useRemoteLedgerStore } from '@/stores/ledgerRemote'
import { useUiStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import type { ApiRecord } from '@/types/api'

const remote = useRemoteLedgerStore()
const ui = useUiStore()
const view = useViewStore()
const { billsMonth, pendingBillsFocus } = storeToRefs(view)
const { homes, highlightedRecordId, dataVersion } = storeToRefs(remote)

const today = todayStr()

const home = computed(() => homes.value[billsMonth.value] ?? null)

const loading = ref(false)
const loadError = ref('')
let loadSeq = 0

async function loadHome(): Promise<void> {
  const month = billsMonth.value
  const seq = ++loadSeq
  loadError.value = ''
  if (!homes.value[month]) loading.value = true
  try {
    await remote.loadHome(month)
  } catch (error) {
    if (seq === loadSeq) {
      loadError.value =
        error instanceof Error && error.message ? error.message : '账单加载失败，请稍后重试'
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(
  [billsMonth, dataVersion],
  () => {
    void loadHome()
  },
  { immediate: true },
)

const overviewMeta = computed(() => {
  const current = home.value
  if (!current) return ''
  return current.isCurrentMonth
    ? `共 ${current.summary.count} 笔 · 今日 ¥ ${formatMoney(current.summary.todayTotalCents)}`
    : `共 ${current.summary.count} 笔`
})

interface BillGroup {
  date: string
  items: ApiRecord[]
  total: number
}

const groups = computed<BillGroup[]>(() => {
  const current = home.value
  if (!current) return []
  const byDate = new Map<string, ApiRecord[]>()
  for (const record of current.records) {
    const list = byDate.get(record.date)
    if (list) list.push(record)
    else byDate.set(record.date, [record])
  }
  return Array.from(byDate, ([date, items]) => ({
    date,
    items,
    total: items.reduce((sum, record) => sum + record.amount, 0),
  }))
})

const emptyTitle = computed(() => {
  const current = home.value
  if (!current) return '本月还没有账单'
  return current.isCurrentMonth ? '本月还没有账单' : `${formatMonth(current.month)}没有账单`
})

const focusedDate = ref<string | null>(null)
let focusTimer: ReturnType<typeof setTimeout> | null = null

async function applyPendingFocus(): Promise<void> {
  const focus = pendingBillsFocus.value
  const current = home.value
  if (!focus || !current || focus.month !== billsMonth.value || current.month !== billsMonth.value) {
    return
  }
  view.clearPendingBillsFocus()
  await nextTick()
  await new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
    else setTimeout(resolve, 0)
  })
  const target = document.querySelector<HTMLElement>(`[data-bill-group="${focus.date}"]`)
  if (target && typeof target.scrollIntoView === 'function') {
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
  }
  focusedDate.value = focus.date
  if (focusTimer) clearTimeout(focusTimer)
  focusTimer = setTimeout(() => {
    focusedDate.value = null
    focusTimer = null
  }, 1600)
}

watch(
  [() => pendingBillsFocus.value?.nonce, home],
  () => {
    void applyPendingFocus()
  },
  { flush: 'post', immediate: true },
)

onBeforeUnmount(() => {
  if (focusTimer) clearTimeout(focusTimer)
})
</script>

<template>
  <MonthNav v-model:month="billsMonth" />

  <main class="flex-1 px-lg flex flex-col gap-xl">
    <template v-if="home">
      <section aria-label="月度概览">
        <article class="bg-pink-100 rounded-lg p-xl">
          <header class="mb-xs">
            <h2 class="font-body text-body-md text-light-on-surface-variant">本月支出</h2>
            <p class="font-display text-display-lg text-light-on-surface tabular-nums mt-xs">
              ¥ {{ formatMoney(home.summary.totalCents) }}
            </p>
          </header>
          <div>
            <p class="font-body text-body-md text-light-on-surface-variant tabular-nums">
              {{ overviewMeta }}
            </p>
          </div>
        </article>
      </section>

      <section
        v-if="groups.length > 0"
        aria-label="每日账单明细"
        class="flex flex-col gap-lg"
      >
        <div
          v-for="group in groups"
          :key="group.date"
          :data-bill-group="group.date"
          class="flex flex-col gap-sm"
        >
          <div
            class="flex items-center justify-between gap-sm px-xs rounded-md transition-colors duration-state-change"
            :class="focusedDate === group.date ? 'text-pink-700' : 'text-light-on-surface-variant'"
          >
            <span class="font-label text-label-md">{{ formatGroupDate(group.date, today) }}</span>
            <span class="font-label text-label-md tabular-nums">¥ {{ formatMoney(group.total) }}</span>
          </div>

          <ul
            class="bg-light-surface-card rounded-lg divide-y divide-divider overflow-hidden card-shadow"
            :class="focusedDate === group.date ? 'ring-2 ring-pink-300' : ''"
          >
            <li v-for="record in group.items" :key="record.id">
              <button
                type="button"
                class="w-full text-left px-lg py-md min-h-[64px] flex items-center justify-between gap-md hover:bg-pink-50 active:bg-pink-200 transition-colors duration-state-change"
                :class="highlightedRecordId === record.id ? 'bg-pink-100' : ''"
                @click="ui.openRecord(record.id)"
              >
                <span class="flex items-center gap-md min-w-0">
                  <CategoryAvatar :category="record.category" />
                  <span class="min-w-0 block">
                    <span class="font-title text-title-md text-light-on-surface truncate block">
                      {{ record.category.name }}
                    </span>
                    <span
                      v-if="record.note"
                      class="font-body text-body-md text-light-on-surface-variant truncate block"
                    >
                      {{ record.note }}
                    </span>
                  </span>
                </span>
                <span class="font-title text-title-md text-light-on-surface tabular-nums shrink-0">
                  -¥ {{ formatMoney(record.amount) }}
                </span>
              </button>
            </li>
          </ul>
        </div>
      </section>

      <EmptyState
        v-else
        icon="🌸"
        :title="emptyTitle"
        description="点一下右下角「＋」，10 秒记一笔"
      >
        <button
          type="button"
          class="mt-sm h-12 px-xl rounded-full bg-light-primary text-light-on-primary inline-flex items-center gap-sm hover:bg-light-primary-hover active:scale-[0.97] transition-transform duration-state-change ease-state-change"
          @click="ui.openRecord()"
        >
          <AppIcon name="edit_note" class="text-[24px]" />
          <span class="font-label text-label-lg">记一笔</span>
        </button>
      </EmptyState>
    </template>

    <template v-else-if="loadError">
      <section class="bg-light-surface-card rounded-lg p-xl flex flex-col gap-md card-shadow" role="alert">
        <div class="flex items-center gap-sm text-danger">
          <AppIcon name="error" class="text-[20px]" />
          <h2 class="font-title text-title-md">账单加载失败</h2>
        </div>
        <p class="font-body text-body-md text-light-on-surface-variant break-words">
          {{ loadError }}
        </p>
        <button
          type="button"
          class="self-start h-10 px-lg rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-hover active:scale-[0.97] transition-transform duration-state-change"
          @click="loadHome"
        >
          重试
        </button>
      </section>
    </template>

    <template v-else>
      <section aria-label="正在加载账单" role="status" class="flex flex-col gap-md">
        <div class="bg-pink-100 rounded-lg p-xl animate-pulse h-[132px]" aria-hidden="true"></div>
        <p class="font-body text-body-md text-light-on-surface-variant text-center">正在加载账单…</p>
      </section>
    </template>
  </main>
</template>
