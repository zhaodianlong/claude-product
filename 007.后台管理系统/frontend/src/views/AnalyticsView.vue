<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  ArrowRight,
  CalendarRange,
  LoaderCircle,
  RefreshCw,
  ReceiptText,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-vue-next'
import PageHeader from '@/components/common/PageHeader.vue'
import RangeFilter from '@/components/common/RangeFilter.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import CategoryTag from '@/components/common/CategoryTag.vue'
import BarChart from '@/components/charts/BarChart.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import { useAuthStore } from '@/stores/auth'
import { fetchAnalytics } from '@/lib/adminApi'
import { ApiError } from '@/lib/api'
import { rangeForPreset, type RangePreset } from '@/lib/date'
import type { DashboardData, DateRange } from '@/types/api'
import {
  accountInitial,
  formatAxisDate,
  formatCompactYuan,
  formatNumber,
  formatPercent,
  formatShortDate,
  formatYuan,
  formatYuanTight,
} from '@/lib/format'

const auth = useAuthStore()

const preset = ref<RangePreset>('30d')
const range = ref<DateRange>(rangeForPreset('30d'))

const data = ref<DashboardData | null>(null)
const loading = ref(false)
const error = ref('')
let requestSeq = 0

const metrics = computed(() => data.value?.metrics ?? null)

const expensePoints = computed(() =>
  (data.value?.expenseTrend ?? []).map((point) => ({
    label: formatShortDate(point.date),
    axisLabel: formatAxisDate(point.date),
    value: point.totalCents,
    secondary: `${formatNumber(point.count)} 笔`,
  })),
)

const hasExpenseTrend = computed(
  () => (data.value?.expenseTrend ?? []).some((point) => point.totalCents > 0),
)

const expenseDays = computed(
  () => (data.value?.expenseTrend ?? []).filter((point) => point.totalCents > 0).length,
)

const dayCount = computed(() => data.value?.expenseTrend.length ?? 0)

const dailyAverageCents = computed(() => {
  const m = metrics.value
  if (!m || dayCount.value === 0) return 0
  return Math.round(m.totalExpenseCents / dayCount.value)
})

const topCategory = computed(() => data.value?.topCategories[0] ?? null)
const topUser = computed(() => data.value?.topUsers[0] ?? null)

const categoryTotalCents = computed(() => metrics.value?.totalExpenseCents ?? 0)

const secondaryMetrics = computed(() => {
  const m = metrics.value
  if (!m) return []
  return [
    {
      label: '记账用户数',
      value: `${formatNumber(m.usersWithRecords)} 人`,
      hint: '区间内产生过支出',
    },
    {
      label: '记账用户人均',
      value: formatYuan(m.avgPerBillingUserCents),
      hint: '支出总额 ÷ 记账用户',
    },
    {
      label: '日均支出',
      value: formatYuan(dailyAverageCents.value),
      hint: `按 ${dayCount.value} 个自然日折算`,
    },
    {
      label: '有支出天数',
      value: `${formatNumber(expenseDays.value)} 天`,
      hint: `占 ${dayCount.value} 天的 ${dayCount.value > 0 ? formatPercent((expenseDays.value / dayCount.value) * 100) : '0.0%'}`,
    },
  ]
})

const insightText = computed(() => {
  const m = metrics.value
  if (!m) return ''
  if (m.recordCount === 0) return '当前时间范围内没有支出记录，可切换时间范围或等待用户记账。'
  const parts: string[] = []
  if (topCategory.value) {
    parts.push(
      `「${topCategory.value.name}」是区间内最大支出分类，占 ${formatPercent(topCategory.value.percentage)}`,
    )
  }
  if (m.maxExpenseDay) {
    parts.push(`最高单日出现在 ${formatShortDate(m.maxExpenseDay.date)}（${formatYuan(m.maxExpenseDay.totalCents)}）`)
  }
  if (topUser.value) {
    parts.push(`支出最高的用户是 ${topUser.value.account}（${formatYuan(topUser.value.totalCents)}）`)
  }
  return `${parts.join('；')}。`
})

function userShare(totalCents: number): number {
  if (!metrics.value || metrics.value.totalExpenseCents <= 0) return 0
  return Math.min(100, (totalCents / metrics.value.totalExpenseCents) * 100)
}

function categoryBarWidth(percentage: number): string {
  if (percentage <= 0) return '0%'
  return `${Math.max(percentage, 1.5)}%`
}

function userBarWidth(totalCents: number): string {
  const share = userShare(totalCents)
  if (share <= 0) return '0%'
  return `${Math.max(share, 1.5)}%`
}

async function load(): Promise<void> {
  const token = auth.token
  if (!token) return
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  try {
    const result = await fetchAnalytics(range.value, token)
    if (seq !== requestSeq) return
    data.value = result
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err instanceof ApiError ? err.message : '加载支出分析失败，请稍后重试'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch(range, () => void load(), { deep: true, immediate: true })
</script>

<template>
  <div data-testid="analytics-page">
    <PageHeader title="支出分析" description="按时间范围分析支出趋势、分类结构与用户贡献，仅统计支出。">
      <span
        v-if="data"
        class="hidden items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink-faint sm:inline-flex"
      >
        {{ data.range.from }} ~ {{ data.range.to }}
      </span>
      <button
        type="button"
        class="btn-secondary btn-sm"
        :disabled="loading"
        data-testid="analytics-refresh"
        @click="load"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
        {{ loading ? '刷新中' : '刷新' }}
      </button>
    </PageHeader>

    <div class="card mb-4 p-4">
      <RangeFilter v-model:range="range" v-model:preset="preset" />
    </div>

    <div v-if="loading && !data" class="space-y-4">
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div v-for="i in 4" :key="i" class="card p-5">
          <div class="space-y-3">
            <div class="skeleton h-3 w-20"></div>
            <div class="skeleton h-7 w-28"></div>
            <div class="skeleton h-3 w-32"></div>
          </div>
        </div>
      </div>
      <div class="card p-5">
        <div class="skeleton mb-5 h-4 w-32"></div>
        <div class="skeleton h-[250px] w-full"></div>
      </div>
      <div class="grid gap-4 xl:grid-cols-5">
        <div class="card p-5 xl:col-span-3">
          <div class="skeleton mb-5 h-4 w-32"></div>
          <div class="skeleton h-[260px] w-full"></div>
        </div>
        <div class="card p-5 xl:col-span-2">
          <div class="skeleton mb-5 h-4 w-32"></div>
          <div class="skeleton h-[260px] w-full"></div>
        </div>
      </div>
    </div>

    <div v-else-if="error && !data" class="card">
      <StatePanel state="error" title="加载支出分析失败" :description="error" @retry="load" />
    </div>

    <div v-else-if="data && metrics">
      <div
        v-if="error"
        class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/20 bg-danger-soft px-4 py-2.5 text-sm text-danger"
        role="alert"
      >
        <span>{{ error }}</span>
        <button type="button" class="btn-secondary btn-sm" @click="load">重试</button>
      </div>

      <!-- 洞察条 -->
      <div
        class="mb-4 flex items-start gap-3 rounded-2xl border border-brand-100 bg-brand-50/70 px-4 py-3.5"
        data-testid="analytics-insight"
      >
        <span class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface text-brand-600 shadow-sm">
          <TrendingUp class="h-4 w-4" />
        </span>
        <div class="min-w-0">
          <p class="text-xs font-semibold text-brand-700">区间洞察</p>
          <p class="mt-0.5 text-sm leading-relaxed text-ink-soft">{{ insightText }}</p>
        </div>
      </div>

      <!-- 指标 -->
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="card p-5" data-testid="analytics-total-expense">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-medium text-ink-faint">区间支出总额</p>
              <p class="mt-2 truncate text-[28px] font-semibold leading-none tracking-tight tabular-nums text-ink">
                {{ formatYuan(metrics.totalExpenseCents) }}
              </p>
              <p class="mt-3 text-xs text-ink-faint">仅支出 · 不含收入</p>
            </div>
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Wallet class="h-5 w-5" />
            </span>
          </div>
        </div>
        <div class="card p-5">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-medium text-ink-faint">账单笔数</p>
              <p class="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-ink">
                {{ formatNumber(metrics.recordCount) }}
                <span class="ml-1 text-sm font-normal text-ink-faint">笔</span>
              </p>
              <p class="mt-3 text-xs text-ink-faint">单笔均值 {{ formatYuan(metrics.avgPerRecordCents) }}</p>
            </div>
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info">
              <ReceiptText class="h-5 w-5" />
            </span>
          </div>
        </div>
        <div class="card p-5">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-medium text-ink-faint">记账用户</p>
              <p class="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-ink">
                {{ formatNumber(metrics.usersWithRecords) }}
                <span class="ml-1 text-sm font-normal text-ink-faint">人</span>
              </p>
              <p class="mt-3 text-xs text-ink-faint">占累计用户 {{ metrics.totalUsers > 0 ? formatPercent((metrics.usersWithRecords / metrics.totalUsers) * 100) : '0.0%' }}</p>
            </div>
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
              <Users class="h-5 w-5" />
            </span>
          </div>
        </div>
        <div class="card p-5">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-medium text-ink-faint">最高单日支出</p>
              <p class="mt-2 truncate text-[28px] font-semibold leading-none tracking-tight tabular-nums text-ink">
                {{ metrics.maxExpenseDay ? formatYuan(metrics.maxExpenseDay.totalCents) : '—' }}
              </p>
              <p class="mt-3 text-xs text-ink-faint">
                {{ metrics.maxExpenseDay ? formatShortDate(metrics.maxExpenseDay.date) : '区间内暂无支出' }}
              </p>
            </div>
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
              <CalendarRange class="h-5 w-5" />
            </span>
          </div>
        </div>
      </div>

      <!-- 次级指标 -->
      <div class="card mt-4 grid grid-cols-2 divide-line-soft px-2 py-1 sm:divide-x xl:grid-cols-4">
        <div v-for="item in secondaryMetrics" :key="item.label" class="px-4 py-3">
          <p class="text-xs text-ink-faint">{{ item.label }}</p>
          <p class="mt-1.5 text-lg font-semibold tabular-nums text-ink">{{ item.value }}</p>
          <p class="mt-0.5 text-[11px] text-ink-faint">{{ item.hint }}</p>
        </div>
      </div>

      <!-- 趋势 -->
      <section class="card mt-4 p-5" data-testid="analytics-trend-card">
        <div class="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="section-title">每日支出趋势</h3>
            <p class="mt-0.5 text-xs text-ink-faint">按消费日期汇总 · 单位：元，悬停或聚焦柱条查看当日明细</p>
          </div>
          <div class="flex items-center gap-2">
            <span v-if="loading" class="inline-flex items-center gap-1.5 text-xs text-ink-faint">
              <LoaderCircle class="h-3.5 w-3.5 animate-spin" /> 更新中
            </span>
            <span class="badge bg-brand-50 text-brand-700">
              日均 {{ formatYuan(dailyAverageCents) }}
            </span>
          </div>
        </div>
        <BarChart
          v-if="hasExpenseTrend"
          :points="expensePoints"
          value-type="money"
          color="brand"
          :plot-height="250"
        />
        <StatePanel
          v-else
          state="empty"
          compact
          title="区间内暂无支出记录"
          description="切换时间范围后，这里会展示每日支出变化。"
        />
      </section>

      <!-- 分类 / 用户 -->
      <div class="mt-4 grid gap-4 xl:grid-cols-5">
        <section class="card min-w-0 p-5 xl:col-span-3" data-testid="analytics-categories">
          <div class="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 class="section-title">分类支出结构</h3>
              <p class="mt-0.5 text-xs text-ink-faint">按分类汇总金额与占比，最多展示前 10 个分类</p>
            </div>
            <span class="text-xs text-ink-faint">合计 {{ formatYuan(categoryTotalCents) }}</span>
          </div>

          <div v-if="data.topCategories.length > 0" class="flex flex-col gap-6 sm:flex-row sm:items-start">
            <div class="flex shrink-0 justify-center sm:sticky sm:top-24 sm:pt-2">
              <DonutChart
                :items="
                  data.topCategories.map((item) => ({
                    label: item.name,
                    value: item.totalCents,
                    color: item.color ?? undefined,
                  }))
                "
                :size="176"
                center-label="区间支出"
                :center-value="formatCompactYuan(categoryTotalCents)"
              />
            </div>
            <ul class="min-w-0 flex-1 space-y-3">
              <li v-for="category in data.topCategories" :key="category.categoryId">
                <div class="flex items-center gap-3">
                  <CategoryTag
                    class="min-w-0 flex-1"
                    size="sm"
                    :name="category.name"
                    :icon="category.icon"
                    :color="category.color"
                  />
                  <span class="shrink-0 text-xs tabular-nums text-ink-faint">
                    {{ formatNumber(category.count) }} 笔
                  </span>
                  <span class="w-[72px] shrink-0 text-right text-sm font-medium tabular-nums text-ink">
                    {{ formatYuanTight(category.totalCents) }}
                  </span>
                  <span class="w-12 shrink-0 text-right text-xs tabular-nums text-ink-faint">
                    {{ formatPercent(category.percentage) }}
                  </span>
                </div>
                <div class="mt-1.5 ml-8 h-1.5 overflow-hidden rounded-full bg-line-soft">
                  <div
                    class="h-full rounded-full transition-all duration-500"
                    :style="{
                      width: categoryBarWidth(category.percentage),
                      backgroundColor: category.color || '#8A9099',
                    }"
                  ></div>
                </div>
              </li>
            </ul>
          </div>
          <StatePanel
            v-else
            state="empty"
            compact
            title="区间内暂无分类支出"
            description="产生账单后，这里会展示各分类的金额与占比。"
          />
        </section>

        <section class="card min-w-0 p-5 xl:col-span-2" data-testid="analytics-users">
          <div class="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 class="section-title">用户支出贡献</h3>
              <p class="mt-0.5 text-xs text-ink-faint">区间内支出金额前 10 名及占比</p>
            </div>
            <RouterLink
              :to="{ name: 'users' }"
              class="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              全部用户 <ArrowRight class="h-3.5 w-3.5" />
            </RouterLink>
          </div>

          <ol v-if="data.topUsers.length > 0" class="space-y-3">
            <li v-for="(item, index) in data.topUsers" :key="item.userId">
              <RouterLink
                :to="{ name: 'user-detail', params: { id: item.userId } }"
                class="group block rounded-xl p-2 -mx-2 transition-colors hover:bg-canvas/80"
              >
                <div class="flex items-center gap-2.5">
                  <span
                    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold tabular-nums"
                    :class="index < 3 ? 'bg-brand-50 text-brand-700' : 'bg-canvas text-ink-faint'"
                  >
                    {{ index + 1 }}
                  </span>
                  <span
                    class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-canvas text-xs font-semibold text-ink-soft"
                    aria-hidden="true"
                  >
                    {{ accountInitial(item.account) }}
                  </span>
                  <span class="min-w-0 flex-1 truncate text-sm font-medium text-ink group-hover:text-brand-700">
                    {{ item.account }}
                  </span>
                  <span class="shrink-0 text-right">
                    <span class="block text-sm font-medium tabular-nums text-ink">
                      {{ formatYuanTight(item.totalCents) }}
                    </span>
                    <span class="block text-[11px] text-ink-faint">
                      {{ formatNumber(item.count) }} 笔 · {{ formatPercent(userShare(item.totalCents)) }}
                    </span>
                  </span>
                </div>
                <div class="mt-2 ml-[62px] h-1.5 overflow-hidden rounded-full bg-line-soft">
                  <div
                    class="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600 transition-all duration-500"
                    :style="{ width: userBarWidth(item.totalCents) }"
                  ></div>
                </div>
              </RouterLink>
            </li>
          </ol>
          <StatePanel
            v-else
            state="empty"
            compact
            title="区间内暂无支出用户"
            description="产生账单后，这里会展示用户支出排行。"
          />
        </section>
      </div>
    </div>
  </div>
</template>
