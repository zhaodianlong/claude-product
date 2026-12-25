<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Clock,
  LoaderCircle,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Settings2,
  UserRound,
  Wallet,
} from 'lucide-vue-next'
import StatePanel from '@/components/common/StatePanel.vue'
import CategoryTag from '@/components/common/CategoryTag.vue'
import BarChart from '@/components/charts/BarChart.vue'
import DonutChart from '@/components/charts/DonutChart.vue'
import { useAuthStore } from '@/stores/auth'
import { fetchUserDetail } from '@/lib/adminApi'
import { ApiError } from '@/lib/api'
import { isValidDateString } from '@/lib/date'
import type { UserDetailData } from '@/types/api'
import {
  accountInitial,
  formatCompactYuan,
  formatDateTime,
  formatMonthLabel,
  formatNumber,
  formatPercent,
  formatYuan,
  formatYuanTight,
} from '@/lib/format'

const route = useRoute()
const auth = useAuthStore()

const userId = computed(() => String(route.params.id ?? ''))

const rangeFrom = ref('')
const rangeTo = ref('')
const appliedRange = ref<{ from: string; to: string } | null>(null)
const rangeError = ref('')

const data = ref<UserDetailData | null>(null)
const loading = ref(false)
const error = ref('')
let requestSeq = 0

const summary = computed(() => data.value?.summary ?? null)
const avgPerRecordCents = computed(() => {
  const s = summary.value
  if (!s || s.count === 0) return 0
  return Math.round(s.totalCents / s.count)
})

const monthlyPoints = computed(() =>
  (data.value?.monthlyTrend ?? []).map((item) => ({
    label: formatMonthLabel(item.month),
    axisLabel: `${Number(item.month.slice(5, 7))}月`,
    value: item.totalCents,
    secondary: `${formatNumber(item.count)} 笔`,
  })),
)

const hasMonthlyTrend = computed(
  () => (data.value?.monthlyTrend ?? []).some((item) => item.totalCents > 0),
)

const topCategory = computed(() => data.value?.categories[0] ?? null)

const recordsLink = computed(() => ({
  name: 'records',
  query: {
    userId: data.value?.user.id ?? userId.value,
    account: data.value?.user.account ?? undefined,
  },
}))

function validateRange(): string {
  if ((rangeFrom.value && !rangeTo.value) || (!rangeFrom.value && rangeTo.value)) {
    return '请同时选择开始日期和结束日期'
  }
  if (rangeFrom.value && !isValidDateString(rangeFrom.value)) return '开始日期格式不正确'
  if (rangeTo.value && !isValidDateString(rangeTo.value)) return '结束日期格式不正确'
  if (rangeFrom.value && rangeTo.value && rangeFrom.value > rangeTo.value) {
    return '开始日期不能晚于结束日期'
  }
  return ''
}

function applyRange(): void {
  const message = validateRange()
  if (message) {
    rangeError.value = message
    return
  }
  rangeError.value = ''
  appliedRange.value =
    rangeFrom.value && rangeTo.value ? { from: rangeFrom.value, to: rangeTo.value } : null
  void load()
}

function clearRange(): void {
  rangeFrom.value = ''
  rangeTo.value = ''
  rangeError.value = ''
  if (appliedRange.value === null) return
  appliedRange.value = null
  void load()
}

async function load(): Promise<void> {
  const token = auth.token
  if (!token || !userId.value) return
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  try {
    const result = await fetchUserDetail(
      userId.value,
      appliedRange.value
        ? { from: appliedRange.value.from, to: appliedRange.value.to }
        : {},
      token,
    )
    if (seq !== requestSeq) return
    data.value = result
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err instanceof ApiError ? err.message : '加载用户详情失败，请稍后重试'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch(
  userId,
  () => {
    data.value = null
    rangeFrom.value = ''
    rangeTo.value = ''
    appliedRange.value = null
    rangeError.value = ''
    void load()
  },
  { immediate: true },
)
</script>

<template>
  <div data-testid="user-detail-page">
    <div class="mb-4">
      <RouterLink
        :to="{ name: 'users' }"
        class="inline-flex items-center gap-1.5 rounded-lg py-1 text-sm font-medium text-ink-soft transition-colors hover:text-brand-600"
      >
        <ArrowLeft class="h-4 w-4" />
        返回用户列表
      </RouterLink>
    </div>

    <!-- 首次加载 -->
    <div v-if="loading && !data" class="space-y-4">
      <div class="card p-5">
        <div class="flex items-center gap-4">
          <div class="skeleton h-14 w-14 rounded-full"></div>
          <div class="space-y-2.5">
            <div class="skeleton h-5 w-40"></div>
            <div class="skeleton h-3 w-64"></div>
          </div>
        </div>
      </div>
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div v-for="i in 4" :key="i" class="card p-4">
          <div class="skeleton mb-3 h-3 w-20"></div>
          <div class="skeleton h-7 w-28"></div>
        </div>
      </div>
      <div class="card p-5">
        <div class="skeleton mb-4 h-4 w-28"></div>
        <div class="skeleton h-[220px] w-full"></div>
      </div>
    </div>

    <!-- 加载失败 -->
    <div v-else-if="error && !data" class="card">
      <StatePanel state="error" title="加载用户详情失败" :description="error" @retry="load">
        <RouterLink :to="{ name: 'users' }" class="btn-secondary btn-sm mt-4">
          返回用户列表
        </RouterLink>
      </StatePanel>
    </div>

    <template v-else-if="data">
      <!-- 用户资料 + 记账偏好 -->
      <div class="grid gap-4 xl:grid-cols-3">
        <section class="card p-5 xl:col-span-2">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div class="flex min-w-0 items-center gap-4">
              <span
                class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-100 to-brand-200 text-xl font-semibold text-brand-700"
                aria-hidden="true"
              >
                {{ accountInitial(data.user.account) }}
              </span>
              <div class="min-w-0">
                <h2
                  class="truncate text-xl font-semibold tracking-tight text-ink"
                  data-testid="user-detail-account"
                >
                  {{ data.user.account }}
                </h2>
                <p class="mt-1 text-xs text-ink-faint">
                  C 端用户 · ID {{ data.user.id }}
                  <span class="mx-1.5 text-line">|</span>
                  注册于 {{ formatDateTime(data.user.createdAt) }}
                </p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="btn-secondary btn-sm"
                :disabled="loading"
                data-testid="user-detail-refresh"
                @click="load"
              >
                <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
                刷新
              </button>
              <RouterLink :to="recordsLink" class="btn-primary btn-sm" data-testid="user-detail-records-link">
                <ReceiptText class="h-3.5 w-3.5" />
                查看账单明细
              </RouterLink>
            </div>
          </div>

          <dl class="mt-5 grid gap-4 border-t border-line-soft pt-5 sm:grid-cols-3">
            <div>
              <dt class="flex items-center gap-1.5 text-xs text-ink-faint">
                <CalendarDays class="h-3.5 w-3.5" /> 注册时间
              </dt>
              <dd class="mt-1 text-sm font-medium tabular-nums text-ink">
                {{ formatDateTime(data.user.createdAt) }}
              </dd>
            </div>
            <div>
              <dt class="flex items-center gap-1.5 text-xs text-ink-faint">
                <Clock class="h-3.5 w-3.5" /> 最近登录
              </dt>
              <dd class="mt-1 text-sm font-medium tabular-nums text-ink">
                {{ formatDateTime(data.user.lastLoginAt, '从未登录') }}
              </dd>
            </div>
            <div>
              <dt class="flex items-center gap-1.5 text-xs text-ink-faint">
                <UserRound class="h-3.5 w-3.5" /> 资料更新时间
              </dt>
              <dd class="mt-1 text-sm font-medium tabular-nums text-ink">
                {{ formatDateTime(data.user.updatedAt) }}
              </dd>
            </div>
          </dl>
        </section>

        <section class="card p-5">
          <div class="flex items-center gap-2">
            <Settings2 class="h-4 w-4 text-brand-500" />
            <h3 class="section-title">记账偏好</h3>
          </div>
          <p class="mt-1 text-xs text-ink-faint">来自 C 端用户设置，只读展示</p>
          <dl class="mt-4 space-y-3.5">
            <div class="flex items-start justify-between gap-3">
              <dt class="text-xs text-ink-faint">上次使用分类</dt>
              <dd class="text-right text-sm font-medium text-ink">
                <template v-if="data.settings.lastCategoryId">
                  {{ data.settings.lastCategoryName || '未知分类' }}
                  <span class="block text-[11px] font-normal text-ink-faint">
                    {{ data.settings.lastCategoryId }}
                  </span>
                </template>
                <span v-else class="font-normal text-ink-faint">—</span>
              </dd>
            </div>
            <div class="flex items-start justify-between gap-3">
              <dt class="text-xs text-ink-faint">上次支付方式</dt>
              <dd class="text-right text-sm font-medium text-ink">
                {{ data.settings.lastPayment || '未设置' }}
              </dd>
            </div>
            <div class="flex items-start justify-between gap-3">
              <dt class="text-xs text-ink-faint">上次备份时间</dt>
              <dd class="text-right text-sm font-medium tabular-nums text-ink">
                {{ formatDateTime(data.settings.lastBackupAt, '从未备份') }}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <!-- 支出范围筛选 -->
      <div class="card mt-4 flex flex-wrap items-end justify-between gap-3 p-4">
        <div class="flex flex-wrap items-end gap-3">
          <div>
            <label for="detail-range-from" class="field-label">支出开始日期（可选）</label>
            <input
              id="detail-range-from"
              v-model="rangeFrom"
              type="date"
              class="field-input !h-9 !w-[146px] !text-xs"
              data-testid="user-detail-from"
              @change="rangeError = ''"
            />
          </div>
          <div>
            <label for="detail-range-to" class="field-label">支出结束日期（可选）</label>
            <input
              id="detail-range-to"
              v-model="rangeTo"
              type="date"
              class="field-input !h-9 !w-[146px] !text-xs"
              data-testid="user-detail-to"
              @change="rangeError = ''"
            />
          </div>
          <button type="button" class="btn-primary btn-sm !h-9" data-testid="user-detail-apply-range" @click="applyRange">
            应用范围
          </button>
          <button
            type="button"
            class="btn-secondary btn-sm !h-9"
            :disabled="!appliedRange && !rangeFrom && !rangeTo"
            data-testid="user-detail-clear-range"
            @click="clearRange"
          >
            <RotateCcw class="h-3.5 w-3.5" />
            全部时间
          </button>
        </div>
        <div class="text-right">
          <p v-if="rangeError" class="text-xs text-danger" role="alert">{{ rangeError }}</p>
          <p v-else class="text-xs text-ink-faint">
            <template v-if="data.range">
              当前统计范围：{{ data.range.from }} ~ {{ data.range.to }}（分类、汇总与占比）
            </template>
            <template v-else>当前统计范围：全部时间</template>
          </p>
        </div>
      </div>

      <div
        v-if="error"
        class="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/20 bg-danger-soft px-4 py-2.5 text-sm text-danger"
        role="alert"
      >
        <span>{{ error }}</span>
        <button type="button" class="btn-secondary btn-sm" @click="load">重试</button>
      </div>

      <!-- 支出汇总 -->
      <div v-if="summary" class="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="card p-4" data-testid="user-detail-total">
          <p class="text-xs text-ink-faint">支出总额{{ data.range ? '（所选范围）' : '（全部时间）' }}</p>
          <p class="mt-2 truncate text-2xl font-semibold tabular-nums tracking-tight text-ink">
            {{ formatYuan(summary.totalCents) }}
          </p>
          <p class="mt-2 text-[11px] text-ink-faint">
            最大分类：{{ topCategory ? `${topCategory.name} ${formatPercent(topCategory.percentage)}` : '—' }}
          </p>
        </div>
        <div class="card p-4">
          <p class="text-xs text-ink-faint">账单笔数</p>
          <p class="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-ink">
            {{ formatNumber(summary.count) }}
            <span class="ml-0.5 text-sm font-normal text-ink-faint">笔</span>
          </p>
          <p class="mt-2 text-[11px] text-ink-faint">区间内产生的支出记录</p>
        </div>
        <div class="card p-4">
          <p class="text-xs text-ink-faint">单笔均值</p>
          <p class="mt-2 truncate text-2xl font-semibold tabular-nums tracking-tight text-ink">
            {{ formatYuan(avgPerRecordCents) }}
          </p>
          <p class="mt-2 text-[11px] text-ink-faint">支出总额 ÷ 账单笔数</p>
        </div>
        <div class="card p-4">
          <p class="text-xs text-ink-faint">首末消费日期</p>
          <p class="mt-2 text-base font-semibold tabular-nums leading-8 tracking-tight text-ink">
            {{ summary.firstSpendDate || '—' }}
            <span class="mx-1 text-ink-faint">~</span>
            {{ summary.lastSpendDate || '—' }}
          </p>
          <p class="mt-2 text-[11px] text-ink-faint">按记录的消费日期统计</p>
        </div>
      </div>

      <!-- 分类组成 -->
      <div v-if="data.categories.length > 0" class="mt-4 grid gap-4 xl:grid-cols-5">
        <section class="card flex flex-col items-center justify-center p-5 xl:col-span-2" data-testid="user-detail-category-donut">
          <div class="mb-4 flex w-full items-start justify-between gap-2">
            <div>
              <h3 class="section-title">分类占比</h3>
              <p class="mt-0.5 text-xs text-ink-faint">按支出金额计算</p>
            </div>
            <span
              v-if="loading"
              class="inline-flex items-center gap-1.5 text-xs text-ink-faint"
            >
              <LoaderCircle class="h-3.5 w-3.5 animate-spin" />
            </span>
          </div>
          <DonutChart
            :items="
              data.categories.map((item) => ({
                label: item.name,
                value: item.totalCents,
                color: item.color ?? undefined,
              }))
            "
            :size="184"
            center-label="支出合计"
            :center-value="formatCompactYuan(summary?.totalCents ?? 0)"
          />
          <p class="mt-4 text-center text-xs text-ink-faint">
            共 {{ data.categories.length }} 个分类 · {{ formatNumber(summary?.count ?? 0) }} 笔支出
          </p>
        </section>

        <section class="card min-w-0 p-5 xl:col-span-3" data-testid="user-detail-categories">
          <div class="mb-4">
            <h3 class="section-title">分类支出明细</h3>
            <p class="mt-0.5 text-xs text-ink-faint">按金额从高到低排序，占比 = 该分类金额 ÷ 支出总额</p>
          </div>
          <div class="overflow-x-auto">
            <table class="table-base min-w-[460px]">
              <thead>
                <tr>
                  <th>分类</th>
                  <th class="text-right">笔数</th>
                  <th class="text-right">占比</th>
                  <th class="text-right">金额</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="category in data.categories" :key="category.categoryId">
                  <td>
                    <CategoryTag
                      size="sm"
                      :name="category.name"
                      :icon="category.icon"
                      :color="category.color"
                    />
                  </td>
                  <td class="text-right tabular-nums">{{ formatNumber(category.count) }}</td>
                  <td class="text-right tabular-nums">{{ formatPercent(category.percentage) }}</td>
                  <td class="whitespace-nowrap text-right font-medium tabular-nums text-ink">
                    {{ formatYuanTight(category.totalCents) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <div v-else class="card mt-4">
        <StatePanel
          state="empty"
          compact
          title="所选范围内暂无支出"
          description="该用户在当前统计范围（或全部时间）内没有支出记录。"
        />
      </div>

      <!-- 月度趋势 -->
      <section class="card mt-4 p-5" data-testid="user-detail-monthly">
        <div class="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="section-title">月度支出趋势</h3>
            <p class="mt-0.5 text-xs text-ink-faint">按消费月份汇总全部历史支出（不受上方日期范围影响）</p>
          </div>
          <span v-if="loading" class="inline-flex items-center gap-1.5 text-xs text-ink-faint">
            <LoaderCircle class="h-3.5 w-3.5 animate-spin" /> 更新中
          </span>
        </div>
        <BarChart
          v-if="hasMonthlyTrend"
          :points="monthlyPoints"
          value-type="money"
          color="brand"
          :plot-height="200"
        />
        <StatePanel v-else state="empty" compact title="暂无月度支出数据" />
      </section>

      <!-- 最近账单 -->
      <section class="card mt-4 p-5" data-testid="user-detail-recent-records">
        <div class="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="section-title">最近账单</h3>
            <p class="mt-0.5 text-xs text-ink-faint">该用户最近 10 笔支出记录</p>
          </div>
          <RouterLink
            :to="recordsLink"
            class="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
          >
            查看全部账单 <ArrowRight class="h-3.5 w-3.5" />
          </RouterLink>
        </div>

        <div v-if="data.recentRecords.length > 0" class="-mx-2 overflow-x-auto">
          <table class="table-base min-w-[560px]">
            <thead>
              <tr>
                <th>消费日期</th>
                <th>时间</th>
                <th>分类</th>
                <th>备注</th>
                <th class="text-right">金额</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="record in data.recentRecords" :key="record.id">
                <td class="whitespace-nowrap tabular-nums">{{ record.spendDate }}</td>
                <td class="whitespace-nowrap tabular-nums">{{ record.recordTime || '—' }}</td>
                <td>
                  <CategoryTag
                    size="sm"
                    :name="record.categoryName"
                    :icon="record.categoryIcon"
                    :color="record.categoryColor"
                  />
                </td>
                <td class="max-w-[240px]">
                  <span class="block truncate" :title="record.note">{{ record.note || '—' }}</span>
                </td>
                <td class="whitespace-nowrap text-right font-medium tabular-nums text-ink">
                  {{ formatYuanTight(record.amount) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <StatePanel v-else state="empty" compact title="暂无账单记录" />
      </section>

      <p class="mt-5 flex items-center justify-end gap-1.5 text-[11px] text-ink-faint">
        <Wallet class="h-3.5 w-3.5" />
        用户数据来自只读视图 <code class="rounded bg-line-soft px-1.5 py-0.5">v_ledger_users</code>，不包含密码哈希
      </p>
    </template>
  </div>
</template>
