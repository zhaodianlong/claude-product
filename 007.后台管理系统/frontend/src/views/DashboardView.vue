<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import {
  Activity,
  ArrowRight,
  LoaderCircle,
  RefreshCw,
  TrendingUp,
  UserPlus,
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
import { fetchDashboard } from '@/lib/adminApi'
import { ApiError } from '@/lib/api'
import { rangeForPreset, type RangePreset } from '@/lib/date'
import type { DashboardData, DateRange } from '@/types/api'
import {
  accountInitial,
  formatAxisDate,
  formatCompactYuan,
  formatDateTime,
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

const expensePoints = computed(() =>
  (data.value?.expenseTrend ?? []).map((point) => ({
    label: formatShortDate(point.date),
    axisLabel: formatAxisDate(point.date),
    value: point.totalCents,
    secondary: `${formatNumber(point.count)} 笔`,
  })),
)

const userPoints = computed(() =>
  (data.value?.userTrend ?? []).map((point) => ({
    label: formatShortDate(point.date),
    axisLabel: formatAxisDate(point.date),
    value: point.count,
    secondary: point.count > 0 ? '新注册用户' : '无新增',
  })),
)

const hasExpenseTrend = computed(
  () => (data.value?.expenseTrend ?? []).some((point) => point.totalCents > 0),
)

const hasUserTrend = computed(() => (data.value?.userTrend ?? []).some((point) => point.count > 0))

const metrics = computed(() => data.value?.metrics ?? null)

const categoryTotalCents = computed(() => metrics.value?.totalExpenseCents ?? 0)

const secondaryMetrics = computed(() => {
  const m = metrics.value
  if (!m) return []
  return [
    { label: '记账用户', value: `${formatNumber(m.usersWithRecords)} 人`, hint: '区间内产生过账单' },
    { label: '单笔均值', value: formatYuan(m.avgPerRecordCents), hint: '支出总额 ÷ 账单笔数' },
    { label: '用户人均支出', value: formatYuan(m.avgPerUserCents), hint: '支出总额 ÷ 累计用户' },
    {
      label: '记账用户人均',
      value: formatYuan(m.avgPerBillingUserCents),
      hint: '支出总额 ÷ 记账用户',
    },
  ]
})

async function load(): Promise<void> {
  const token = auth.token
  if (!token) return
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  try {
    const result = await fetchDashboard(range.value, token)
    if (seq !== requestSeq) return
    data.value = result
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err instanceof ApiError ? err.message : '加载数据概览失败，请稍后重试'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch(range, () => void load(), { deep: true, immediate: true })
</script>

<template>
  <div>
    <PageHeader title="数据概览" description="聚合用户与支出数据（只读），帮助快速了解整体运营情况。">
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
        data-testid="dashboard-refresh"
        @click="load"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
        {{ loading ? '刷新中' : '刷新' }}
      </button>
    </PageHeader>

    <div class="card mb-4 p-4">
      <RangeFilter v-model:range="range" v-model:preset="preset" />
    </div>

    <!-- 首次加载骨架 -->
    <div v-if="loading && !data" class="space-y-4" data-testid="dashboard-skeleton">
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div v-for="i in 4" :key="i" class="card p-5">
          <div class="flex items-start justify-between">
            <div class="space-y-3">
              <div class="skeleton h-3 w-20"></div>
              <div class="skeleton h-7 w-28"></div>
              <div class="skeleton h-3 w-32"></div>
            </div>
            <div class="skeleton h-10 w-10 rounded-xl"></div>
          </div>
        </div>
      </div>
      <div class="card p-5">
        <div class="skeleton mb-5 h-4 w-36"></div>
        <div class="skeleton h-[230px] w-full"></div>
      </div>
      <div class="grid gap-4 xl:grid-cols-2">
        <div v-for="i in 2" :key="i" class="card p-5">
          <div class="skeleton mb-5 h-4 w-28"></div>
          <div class="skeleton h-[220px] w-full"></div>
        </div>
      </div>
    </div>

    <!-- 首次加载失败 -->
    <div v-else-if="error && !data" class="card">
      <StatePanel state="error" title="加载数据概览失败" :description="error" @retry="load" />
    </div>

    <div v-else-if="data && metrics">
      <!-- 刷新失败提示条 -->
      <div
        v-if="error"
        class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/20 bg-danger-soft px-4 py-2.5 text-sm text-danger"
        role="alert"
      >
        <span>{{ error }}</span>
        <button type="button" class="btn-secondary btn-sm" @click="load">重试</button>
      </div>

      <!-- 核心指标 -->
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="card p-5" data-testid="kpi-total-users">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-medium text-ink-faint">累计注册用户</p>
              <p class="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-ink">
                {{ formatNumber(metrics.totalUsers) }}
                <span class="ml-1 text-sm font-normal text-ink-faint">人</span>
              </p>
              <p class="mt-3 flex items-center gap-1 text-xs text-ink-faint">
                <UserPlus class="h-3.5 w-3.5 text-brand-500" />
                区间新增 {{ formatNumber(metrics.newUsers) }} 人
              </p>
            </div>
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Users class="h-5 w-5" />
            </span>
          </div>
        </div>

        <div class="card p-5" data-testid="kpi-total-expense">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-medium text-ink-faint">区间支出总额</p>
              <p class="mt-2 truncate text-[28px] font-semibold leading-none tracking-tight tabular-nums text-ink">
                {{ formatYuan(metrics.totalExpenseCents) }}
              </p>
              <p class="mt-3 flex items-center gap-1 text-xs text-ink-faint">
                <Wallet class="h-3.5 w-3.5 text-brand-500" />
                共 {{ formatNumber(metrics.recordCount) }} 笔账单
              </p>
            </div>
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
              <Wallet class="h-5 w-5" />
            </span>
          </div>
        </div>

        <div class="card p-5" data-testid="kpi-active-users">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-medium text-ink-faint">活跃用户</p>
              <p class="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-ink">
                {{ formatNumber(metrics.activeUsers) }}
                <span class="ml-1 text-sm font-normal text-ink-faint">人</span>
              </p>
              <p class="mt-3 flex items-center gap-1 text-xs text-ink-faint">
                <Activity class="h-3.5 w-3.5 text-info" />
                区间内有登录记录
              </p>
            </div>
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info">
              <Activity class="h-5 w-5" />
            </span>
          </div>
        </div>

        <div class="card p-5" data-testid="kpi-max-day">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-medium text-ink-faint">最高单日支出</p>
              <p class="mt-2 truncate text-[28px] font-semibold leading-none tracking-tight tabular-nums text-ink">
                {{ metrics.maxExpenseDay ? formatYuan(metrics.maxExpenseDay.totalCents) : '—' }}
              </p>
              <p class="mt-3 flex items-center gap-1 text-xs text-ink-faint">
                <TrendingUp class="h-3.5 w-3.5 text-success" />
                {{
                  metrics.maxExpenseDay
                    ? formatShortDate(metrics.maxExpenseDay.date)
                    : '区间内暂无支出'
                }}
              </p>
            </div>
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
              <TrendingUp class="h-5 w-5" />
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

      <!-- 趋势图 -->
      <div class="mt-4 grid gap-4 xl:grid-cols-2">
        <section class="card p-5" data-testid="expense-trend-card">
          <div class="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 class="section-title">支出趋势</h3>
              <p class="mt-0.5 text-xs text-ink-faint">按消费日期汇总，单位：元</p>
            </div>
            <span v-if="loading" class="inline-flex items-center gap-1.5 text-xs text-ink-faint">
              <LoaderCircle class="h-3.5 w-3.5 animate-spin" /> 更新中
            </span>
          </div>
          <BarChart
            v-if="hasExpenseTrend"
            :points="expensePoints"
            value-type="money"
            color="brand"
            :plot-height="210"
          />
          <StatePanel
            v-else
            state="empty"
            compact
            title="区间内暂无支出记录"
            description="调整时间范围，或等待用户新增账单后再查看趋势。"
          />
        </section>

        <section class="card p-5" data-testid="user-trend-card">
          <div class="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 class="section-title">用户增长</h3>
              <p class="mt-0.5 text-xs text-ink-faint">按注册日期统计区间内新增用户</p>
            </div>
            <span class="badge bg-success-soft text-success">
              新增 {{ formatNumber(metrics.newUsers) }} 人
            </span>
          </div>
          <BarChart
            v-if="hasUserTrend"
            :points="userPoints"
            value-type="count"
            color="green"
            unit=" 人"
            :plot-height="210"
          />
          <StatePanel
            v-else
            state="empty"
            compact
            title="区间内暂无新增用户"
            description="用户可以切换更长的时间范围查看注册趋势。"
          />
        </section>
      </div>

      <!-- 分类 / 用户排行 -->
      <div class="mt-4 grid gap-4 xl:grid-cols-3">
        <section class="card p-5 xl:col-span-2" data-testid="top-categories-card">
          <div class="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 class="section-title">支出分类 TOP 10</h3>
              <p class="mt-0.5 text-xs text-ink-faint">按分类汇总区间支出金额与占比</p>
            </div>
            <span class="text-xs text-ink-faint">合计 {{ formatYuan(categoryTotalCents) }}</span>
          </div>

          <div v-if="data.topCategories.length > 0" class="flex flex-col gap-6 sm:flex-row sm:items-center">
            <div class="flex justify-center sm:pl-2">
              <DonutChart
                :items="
                  data.topCategories.map((item) => ({
                    label: item.name,
                    value: item.totalCents,
                    color: item.color ?? undefined,
                  }))
                "
                :center-label="'区间支出'"
                :center-value="formatCompactYuan(categoryTotalCents)"
              />
            </div>
            <ul class="min-w-0 flex-1 space-y-2">
              <li
                v-for="category in data.topCategories"
                :key="category.categoryId"
                class="flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-canvas/70"
              >
                <span
                  class="h-2.5 w-2.5 shrink-0 rounded-full"
                  :style="{ backgroundColor: category.color || '#8A9099' }"
                  aria-hidden="true"
                ></span>
                <CategoryTag
                  class="min-w-0 flex-1"
                  size="sm"
                  :name="category.name"
                  :icon="category.icon"
                  :color="category.color"
                />
                <div class="shrink-0 text-right">
                  <p class="text-sm font-medium tabular-nums text-ink">
                    {{ formatYuanTight(category.totalCents) }}
                  </p>
                  <p class="text-[11px] text-ink-faint">
                    {{ formatPercent(category.percentage) }} · {{ formatNumber(category.count) }} 笔
                  </p>
                </div>
              </li>
            </ul>
          </div>
          <StatePanel
            v-else
            state="empty"
            compact
            title="区间内暂无分类支出"
            description="产生账单后，这里会展示分类占比与排行。"
          />
        </section>

        <section class="card p-5" data-testid="top-users-card">
          <div class="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 class="section-title">支出用户排行</h3>
              <p class="mt-0.5 text-xs text-ink-faint">区间内支出金额前 10 名</p>
            </div>
            <RouterLink
              :to="{ name: 'users' }"
              class="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              全部用户 <ArrowRight class="h-3.5 w-3.5" />
            </RouterLink>
          </div>

          <ol v-if="data.topUsers.length > 0" class="space-y-1">
            <li v-for="(item, index) in data.topUsers" :key="item.userId">
              <RouterLink
                :to="{ name: 'user-detail', params: { id: item.userId } }"
                class="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-canvas/80"
              >
                <span
                  class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold tabular-nums"
                  :class="
                    index < 3
                      ? 'bg-brand-50 text-brand-700'
                      : 'bg-canvas text-ink-faint'
                  "
                >
                  {{ index + 1 }}
                </span>
                <span
                  class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-canvas text-xs font-semibold text-ink-soft"
                  aria-hidden="true"
                >
                  {{ accountInitial(item.account) }}
                </span>
                <span class="min-w-0 flex-1 truncate text-sm text-ink">{{ item.account }}</span>
                <span class="shrink-0 text-right">
                  <span class="block text-sm font-medium tabular-nums text-ink">
                    {{ formatYuanTight(item.totalCents) }}
                  </span>
                  <span class="block text-[11px] text-ink-faint">{{ formatNumber(item.count) }} 笔</span>
                </span>
              </RouterLink>
            </li>
          </ol>
          <StatePanel v-else state="empty" compact title="区间内暂无支出用户" />
        </section>
      </div>

      <!-- 最新账单 / 最近注册用户 -->
      <div class="mt-4 grid gap-4 xl:grid-cols-3">
        <section class="card min-w-0 p-5 xl:col-span-2" data-testid="recent-records-card">
          <div class="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 class="section-title">最新账单</h3>
              <p class="mt-0.5 text-xs text-ink-faint">全站最近创建的 6 笔支出记录</p>
            </div>
            <RouterLink
              :to="{ name: 'records' }"
              class="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              查看全部 <ArrowRight class="h-3.5 w-3.5" />
            </RouterLink>
          </div>

          <div v-if="data.recentRecords.length > 0" class="-mx-2 overflow-x-auto">
            <table class="table-base min-w-[560px]">
              <thead>
                <tr>
                  <th>用户</th>
                  <th>分类</th>
                  <th>备注</th>
                  <th>消费日期</th>
                  <th class="text-right">金额</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="record in data.recentRecords" :key="`${record.userId}-${record.id}`">
                  <td>
                    <RouterLink
                      :to="{ name: 'user-detail', params: { id: record.userId } }"
                      class="font-medium text-ink hover:text-brand-600"
                    >
                      {{ record.account }}
                    </RouterLink>
                  </td>
                  <td>
                    <CategoryTag
                      size="sm"
                      :name="record.categoryName"
                      :icon="record.categoryIcon"
                      :color="record.categoryColor"
                    />
                  </td>
                  <td class="max-w-[200px]">
                    <span class="block truncate" :title="record.note">
                      {{ record.note || '—' }}
                    </span>
                  </td>
                  <td class="whitespace-nowrap tabular-nums">{{ record.spendDate }}</td>
                  <td class="whitespace-nowrap text-right font-medium tabular-nums text-ink">
                    {{ formatYuanTight(record.amount) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <StatePanel v-else state="empty" compact title="暂无账单" />
        </section>

        <section class="card p-5" data-testid="recent-users-card">
          <div class="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 class="section-title">最近注册用户</h3>
              <p class="mt-0.5 text-xs text-ink-faint">按注册时间倒序</p>
            </div>
            <RouterLink
              :to="{ name: 'users' }"
              class="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              全部 <ArrowRight class="h-3.5 w-3.5" />
            </RouterLink>
          </div>
          <ul v-if="data.recentUsers.length > 0" class="space-y-1">
            <li v-for="user in data.recentUsers" :key="user.id">
              <RouterLink
                :to="{ name: 'user-detail', params: { id: user.id } }"
                class="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-canvas/80"
              >
                <span
                  class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700"
                  aria-hidden="true"
                >
                  {{ accountInitial(user.account) }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium text-ink">{{ user.account }}</span>
                  <span class="block text-[11px] text-ink-faint">
                    注册于 {{ formatDateTime(user.createdAt) }}
                  </span>
                </span>
                <ArrowRight class="h-3.5 w-3.5 shrink-0 text-ink-faint" />
              </RouterLink>
            </li>
          </ul>
          <StatePanel v-else state="empty" compact title="暂无注册用户" />
        </section>
      </div>

      <p class="mt-5 flex items-center justify-end gap-1.5 text-[11px] text-ink-faint">
        <span v-if="loading" class="inline-flex items-center gap-1.5">
          <LoaderCircle class="h-3 w-3 animate-spin" /> 数据刷新中
        </span>
        <span v-else>数据实时聚合自只读视图，未做缓存</span>
      </p>
    </div>
  </div>
</template>
