<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import MonthNav from '@/components/common/MonthNav.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import AppIcon from '@/components/common/AppIcon.vue'
import CategoryAvatar from '@/components/common/CategoryAvatar.vue'
import { formatMonth, formatShortDay, pad2 } from '@/lib/date'
import { formatMoney, formatPercent } from '@/lib/money'
import { trendAxisDays, trendBarHeight, trendYMax } from '@/lib/stats'
import { useRemoteLedgerStore } from '@/stores/ledgerRemote'
import { useViewStore } from '@/stores/view'

const remote = useRemoteLedgerStore()
const view = useViewStore()
const router = useRouter()
const { statsMonth } = storeToRefs(view)
const { statsByMonth, dataVersion } = storeToRefs(remote)

const selectedDay = ref<number | null>(null)

const stats = computed(() => statsByMonth.value[statsMonth.value] ?? null)

const loading = ref(false)
const loadError = ref('')
let loadSeq = 0

async function loadStats(): Promise<void> {
  const month = statsMonth.value
  const seq = ++loadSeq
  loadError.value = ''
  if (!statsByMonth.value[month]) loading.value = true
  try {
    await remote.loadStats(month)
  } catch (error) {
    if (seq === loadSeq) {
      loadError.value =
        error instanceof Error && error.message ? error.message : '统计加载失败，请稍后重试'
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(
  [statsMonth, dataVersion],
  () => {
    void loadStats()
  },
  { immediate: true },
)

const hasRecords = computed(() => (stats.value?.summary.count ?? 0) > 0)

const emptyTitle = computed(() => {
  const current = stats.value
  if (!current) return '本月还没有账单'
  return current.isCurrentMonth ? '本月还没有账单' : `${formatMonth(current.month)}还没有账单`
})

const yMax = computed(() => trendYMax(stats.value?.summary.maxDay?.totalCents ?? 0))

function dayCents(day: number): number {
  return stats.value?.dailyTrend[day - 1]?.totalCents ?? 0
}

function isZeroBar(day: number): boolean {
  return dayCents(day) <= 0
}

function barHeight(day: number): string {
  return `${trendBarHeight(dayCents(day), yMax.value)}%`
}

function isMaxDay(day: number): boolean {
  const maxDay = stats.value?.summary.maxDay
  return Boolean(maxDay) && day === Number(maxDay!.date.slice(8, 10))
}

function barColor(day: number): string {
  if (isMaxDay(day)) return 'bg-pink-700'
  if (day === selectedDay.value) return 'bg-pink-600'
  return 'bg-pink-500'
}

const axisDays = computed(() => (stats.value ? trendAxisDays(stats.value.daysInMonth) : []))
const monthNumber = computed(() => Number(statsMonth.value.slice(5, 7)))

const selectedCents = computed(() => {
  if (selectedDay.value === null) return 0
  return dayCents(selectedDay.value)
})

function selectDay(day: number): void {
  selectedDay.value = day
}

function goToDayBills(): void {
  if (selectedDay.value === null || selectedCents.value <= 0) return
  const date = `${statsMonth.value}-${pad2(selectedDay.value)}`
  view.requestBillsFocus(statsMonth.value, date)
  void router.push({ name: 'bills' })
}

watch(statsMonth, () => {
  selectedDay.value = null
})
</script>

<template>
  <MonthNav v-model:month="statsMonth" />

  <main class="flex-1 px-lg flex flex-col gap-xl">
    <template v-if="stats">
      <template v-if="hasRecords">
        <!-- 月度汇总 -->
        <section aria-label="月度汇总">
          <article class="bg-pink-100 rounded-lg p-xl flex flex-col gap-md">
            <div>
              <h2 class="font-body text-body-md text-light-on-surface-variant">本月总支出</h2>
              <p class="font-display text-display-lg text-light-on-surface tabular-nums mt-xs">
                ¥ {{ formatMoney(stats.summary.totalCents) }}
              </p>
            </div>
            <div class="grid grid-cols-3 gap-sm pt-sm border-t border-baseline">
              <div class="flex flex-col gap-xs min-w-0">
                <span class="font-label text-label-sm text-light-on-surface-variant">消费笔数</span>
                <span class="font-title text-title-md text-light-on-surface tabular-nums">
                  {{ stats.summary.count }} 笔
                </span>
              </div>
              <div class="flex flex-col gap-xs min-w-0">
                <span class="font-label text-label-sm text-light-on-surface-variant">日均支出</span>
                <span class="font-title text-title-md text-light-on-surface tabular-nums">
                  ¥ {{ formatMoney(stats.summary.avgCents) }}
                </span>
              </div>
              <div class="flex flex-col gap-xs min-w-0">
                <span class="font-label text-label-sm text-light-on-surface-variant">最高单日</span>
                <span class="font-title text-title-md text-light-on-surface tabular-nums">
                  ¥ {{ formatMoney(stats.summary.maxDay?.totalCents ?? 0) }}
                </span>
                <span
                  v-if="stats.summary.maxDay"
                  class="font-label text-label-sm text-light-on-surface-variant tabular-nums"
                >
                  {{ formatShortDay(stats.summary.maxDay.date) }}
                </span>
              </div>
            </div>
          </article>
        </section>

        <!-- 分类占比 -->
        <section aria-label="分类占比">
          <article class="bg-light-surface-card rounded-lg p-xl flex flex-col gap-lg card-shadow">
            <header class="flex items-center justify-between gap-sm">
              <h2 class="font-headline text-headline-md text-light-on-surface">分类占比</h2>
              <span class="font-label text-label-sm text-light-on-surface-variant">
                共 {{ stats.categories.length }} 个分类
              </span>
            </header>

            <ul class="flex flex-col gap-lg">
              <li v-for="row in stats.categories" :key="row.category.id" class="flex flex-col gap-sm">
                <div class="flex items-center justify-between gap-sm">
                  <div class="flex items-center gap-md min-w-0">
                    <CategoryAvatar :category="row.category" />
                    <span class="font-title text-title-md text-light-on-surface truncate">
                      {{ row.category.name }}
                    </span>
                  </div>
                  <div class="flex items-baseline gap-sm shrink-0">
                    <span class="font-title text-title-md text-light-on-surface tabular-nums">
                      ¥ {{ formatMoney(row.totalCents) }}
                    </span>
                    <span
                      class="font-label text-label-sm text-light-on-surface-variant tabular-nums w-12 text-right"
                    >
                      {{ formatPercent(row.percentage) }}
                    </span>
                  </div>
                </div>
                <div class="w-full h-2 rounded-sm bg-pink-200 overflow-hidden">
                  <div
                    class="h-full rounded-sm bg-pink-500"
                    :style="{ width: `${Math.max(row.percentage, 2)}%` }"
                  ></div>
                </div>
              </li>
            </ul>
          </article>
        </section>

        <!-- 每日趋势 -->
        <section aria-label="每日趋势">
          <article class="bg-light-surface-card rounded-lg p-xl flex flex-col gap-md card-shadow">
            <header class="flex items-center justify-between gap-sm">
              <h2 class="font-headline text-headline-md text-light-on-surface">每日趋势</h2>
              <span class="font-label text-label-md text-light-on-surface-variant tabular-nums">
                点按柱条查看明细
              </span>
            </header>

            <div class="pt-7 flex flex-col gap-xs">
              <div class="relative flex items-end gap-sm">
                <div
                  class="flex flex-col justify-between h-32 text-right pr-xs shrink-0 font-label text-label-sm text-light-on-surface-variant tabular-nums"
                  aria-hidden="true"
                >
                  <span>{{ yMax }}</span>
                  <span>{{ yMax / 2 }}</span>
                  <span>0</span>
                </div>

                <div
                  class="relative flex-1 h-32 border-b border-baseline flex items-end gap-[3px]"
                  role="group"
                  aria-label="每日支出柱状图"
                >
                  <div
                    class="absolute inset-x-0 top-0 border-t border-divider pointer-events-none"
                    aria-hidden="true"
                  ></div>
                  <div
                    class="absolute inset-x-0 top-1/2 border-t border-divider pointer-events-none"
                    aria-hidden="true"
                  ></div>

                  <button
                    v-for="day in stats.daysInMonth"
                    :key="day"
                    type="button"
                    :aria-label="`${monthNumber}月${day}日 支出 ${formatMoney(dayCents(day))} 元`"
                    :aria-pressed="selectedDay === day"
                    class="flex-1 h-full min-w-0 flex flex-col justify-end items-center relative rounded-sm"
                    @click="selectDay(day)"
                  >
                    <span
                      v-if="isMaxDay(day)"
                      class="absolute -top-[22px] font-label text-label-sm text-pink-700 tabular-nums whitespace-nowrap"
                      aria-hidden="true"
                    >
                      ¥{{ Math.round(dayCents(day) / 100) }}
                    </span>
                    <span
                      v-if="!isZeroBar(day)"
                      class="w-full max-w-[24px] rounded-t-sm transition-colors duration-state-change"
                      :class="barColor(day)"
                      :style="{ height: barHeight(day) }"
                      aria-hidden="true"
                    ></span>
                  </button>
                </div>
              </div>

              <div
                class="pl-8 flex items-center justify-between font-label text-label-sm text-light-on-surface-variant tabular-nums"
                aria-hidden="true"
              >
                <span v-for="mark in axisDays" :key="mark">{{ mark }}</span>
              </div>
            </div>

            <div
              v-if="selectedDay !== null"
              class="bg-pink-50 rounded-md px-md py-sm flex flex-wrap items-center justify-between gap-x-sm gap-y-xs"
            >
              <span class="font-label text-label-md text-light-on-surface tabular-nums whitespace-nowrap">
                ¥ {{ formatMoney(selectedCents) }} · {{ monthNumber }}月{{ selectedDay }}日
              </span>
              <button
                v-if="selectedCents > 0"
                type="button"
                class="ml-auto font-label text-label-md text-pink-700 hover:underline shrink-0 inline-flex items-center gap-xs"
                @click="goToDayBills"
              >
                查看当日账单
                <AppIcon name="chevron_right" class="text-[16px]" />
              </button>
            </div>
          </article>
        </section>
      </template>

      <EmptyState
        v-else
        icon="📊"
        :title="emptyTitle"
        description="记一笔消费后，这里会自动算出分类占比"
      />
    </template>

    <template v-else-if="loadError">
      <section class="bg-light-surface-card rounded-lg p-xl flex flex-col gap-md card-shadow" role="alert">
        <div class="flex items-center gap-sm text-danger">
          <AppIcon name="error" class="text-[20px]" />
          <h2 class="font-title text-title-md">统计加载失败</h2>
        </div>
        <p class="font-body text-body-md text-light-on-surface-variant break-words">
          {{ loadError }}
        </p>
        <button
          type="button"
          class="self-start h-10 px-lg rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-hover active:scale-[0.97] transition-transform duration-state-change"
          @click="loadStats"
        >
          重试
        </button>
      </section>
    </template>

    <template v-else>
      <section aria-label="正在加载统计" role="status" class="flex flex-col gap-md">
        <div class="bg-pink-100 rounded-lg p-xl animate-pulse h-[168px]" aria-hidden="true"></div>
        <p class="font-body text-body-md text-light-on-surface-variant text-center">正在加载统计…</p>
      </section>
    </template>
  </main>
</template>
