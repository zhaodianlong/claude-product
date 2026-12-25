<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Layers, LoaderCircle, RefreshCw, Shapes } from 'lucide-vue-next'
import PageHeader from '@/components/common/PageHeader.vue'
import RangeFilter from '@/components/common/RangeFilter.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import CategoryTag from '@/components/common/CategoryTag.vue'
import { useAuthStore } from '@/stores/auth'
import { fetchCategoryUsage } from '@/lib/adminApi'
import { ApiError } from '@/lib/api'
import { rangeForPreset, type RangePreset } from '@/lib/date'
import type { CategoryUsageItem, DateRange } from '@/types/api'
import { formatNumber, formatPercent, formatYuan, formatYuanTight } from '@/lib/format'

const auth = useAuthStore()

const preset = ref<RangePreset>('30d')
const range = ref<DateRange>(rangeForPreset('30d'))

const items = ref<CategoryUsageItem[]>([])
const responseRange = ref<DateRange | null>(null)
const loaded = ref(false)
const loading = ref(false)
const error = ref('')
const onlyUsed = ref(false)
let requestSeq = 0

const totals = computed(() => {
  const totalCents = items.value.reduce((sum, item) => sum + item.totalCents, 0)
  return {
    totalCents,
    categoryCount: items.value.length,
    presetCount: items.value.filter((item) => item.preset).length,
    customCount: items.value.filter((item) => !item.preset).length,
    usedCount: items.value.filter((item) => item.recordCount > 0).length,
  }
})

const visibleItems = computed(() =>
  onlyUsed.value ? items.value.filter((item) => item.recordCount > 0) : items.value,
)

function share(totalCents: number): number {
  if (totals.value.totalCents <= 0) return 0
  return (totalCents / totals.value.totalCents) * 100
}

function barWidth(totalCents: number): string {
  const pct = share(totalCents)
  if (pct <= 0) return '0%'
  return `${Math.max(pct, 1.5)}%`
}

async function load(): Promise<void> {
  const token = auth.token
  if (!token) return
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  try {
    const result = await fetchCategoryUsage(range.value, token)
    if (seq !== requestSeq) return
    items.value = result.items
    responseRange.value = result.range
    loaded.value = true
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err instanceof ApiError ? err.message : '加载分类统计失败，请稍后重试'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

watch(range, () => void load(), { deep: true, immediate: true })
</script>

<template>
  <div data-testid="categories-page">
    <PageHeader title="分类统计" description="按时间范围统计各分类的拥有与使用情况，同名预设分类已跨用户合并。">
      <span
        v-if="responseRange"
        class="hidden items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink-faint sm:inline-flex"
      >
        {{ responseRange.from }} ~ {{ responseRange.to }}
      </span>
      <button
        type="button"
        class="btn-secondary btn-sm"
        :disabled="loading"
        data-testid="categories-refresh"
        @click="load"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
        {{ loading ? '刷新中' : '刷新' }}
      </button>
    </PageHeader>

    <div class="card mb-4 p-4">
      <RangeFilter v-model:range="range" v-model:preset="preset" />
    </div>

    <div v-if="loading && !loaded" class="card overflow-hidden">
      <div class="space-y-3 p-5">
        <div v-for="i in 8" :key="i" class="flex items-center gap-4">
          <div class="skeleton h-8 w-8 rounded-lg"></div>
          <div class="skeleton h-4 w-28"></div>
          <div class="skeleton ml-auto h-4 w-16"></div>
          <div class="skeleton h-4 w-16"></div>
          <div class="skeleton h-4 w-24"></div>
        </div>
      </div>
    </div>

    <div v-else-if="error && !loaded" class="card">
      <StatePanel state="error" title="加载分类统计失败" :description="error" @retry="load" />
    </div>

    <template v-else-if="loaded">
      <div
        v-if="error"
        class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/20 bg-danger-soft px-4 py-2.5 text-sm text-danger"
        role="alert"
      >
        <span>{{ error }}</span>
        <button type="button" class="btn-secondary btn-sm" @click="load">重试</button>
      </div>

      <!-- 汇总 -->
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div class="card p-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-xs text-ink-faint">分类总数</p>
              <p class="mt-2 text-2xl font-semibold tabular-nums text-ink">
                {{ formatNumber(totals.categoryCount) }}
                <span class="ml-0.5 text-sm font-normal text-ink-faint">个</span>
              </p>
              <p class="mt-2 text-[11px] text-ink-faint">
                预设 {{ totals.presetCount }} · 自定义 {{ totals.customCount }}
              </p>
            </div>
            <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Shapes class="h-[18px] w-[18px]" />
            </span>
          </div>
        </div>
        <div class="card p-4">
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-xs text-ink-faint">区间内有支出的分类</p>
              <p class="mt-2 text-2xl font-semibold tabular-nums text-ink">
                {{ formatNumber(totals.usedCount) }}
                <span class="ml-0.5 text-sm font-normal text-ink-faint">个</span>
              </p>
              <p class="mt-2 text-[11px] text-ink-faint">
                占全部分类的 {{ totals.categoryCount > 0 ? formatPercent((totals.usedCount / totals.categoryCount) * 100) : '0.0%' }}
              </p>
            </div>
            <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-info-soft text-info">
              <Layers class="h-[18px] w-[18px]" />
            </span>
          </div>
        </div>
        <div class="card p-4 sm:col-span-2" data-testid="categories-total-expense">
          <p class="text-xs text-ink-faint">区间支出合计（按分类汇总）</p>
          <p class="mt-2 truncate text-2xl font-semibold tabular-nums tracking-tight text-ink">
            {{ formatYuan(totals.totalCents) }}
          </p>
          <p class="mt-2 text-[11px] text-ink-faint">
            统计口径：所选范围内全部用户按分类归集的支出金额
          </p>
        </div>
      </div>

      <div class="card mt-4 overflow-hidden">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h3 class="section-title">分类使用明细</h3>
            <p class="mt-0.5 text-xs text-ink-faint">
              拥有用户数 = 创建了该分类的用户数；使用人数 = 区间内用该分类记过账的用户数
            </p>
          </div>
          <div class="flex items-center gap-3">
            <span v-if="loading" class="inline-flex items-center gap-1.5 text-xs text-ink-faint">
              <LoaderCircle class="h-3.5 w-3.5 animate-spin" /> 加载中
            </span>
            <label class="inline-flex cursor-pointer select-none items-center gap-2 text-xs text-ink-soft">
              <input
                v-model="onlyUsed"
                type="checkbox"
                class="h-3.5 w-3.5 rounded border-line accent-brand-600"
                data-testid="categories-only-used"
              />
              仅看区间内有支出
            </label>
          </div>
        </div>

        <div v-if="items.length === 0" class="py-4">
          <StatePanel state="empty" title="暂无分类数据" description="C 端用户创建分类后会显示在这里。" />
        </div>
        <div v-else-if="visibleItems.length === 0" class="py-4">
          <StatePanel
            state="empty"
            title="所选区间内没有分类产生支出"
            description="取消勾选「仅看区间内有支出」或调整时间范围后再试。"
          />
        </div>
        <div v-else class="overflow-x-auto">
          <table class="table-base min-w-[880px]" data-testid="categories-table">
            <thead>
              <tr>
                <th>分类</th>
                <th class="text-right">拥有用户数</th>
                <th class="text-right">区间使用人数</th>
                <th class="text-right">区间账单数</th>
                <th class="text-right">区间支出金额</th>
                <th class="w-[170px] text-right">支出占比</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in visibleItems"
                :key="`${item.categoryId}-${item.name}`"
                :data-testid="`category-row-${item.categoryId}`"
              >
                <td>
                  <div class="flex items-center gap-2.5">
                    <CategoryTag
                      size="sm"
                      :name="item.name"
                      :icon="item.icon"
                      :color="item.color"
                    />
                    <span class="badge" :class="item.preset ? 'bg-canvas text-ink-faint' : 'bg-brand-50 text-brand-700'">
                      {{ item.preset ? '预设' : '自定义' }}
                    </span>
                  </div>
                  <span class="mt-1 block pl-8 font-mono text-[11px] text-ink-faint">
                    {{ item.categoryId }}
                  </span>
                </td>
                <td class="text-right tabular-nums">{{ formatNumber(item.ownerCount) }}</td>
                <td class="text-right tabular-nums">{{ formatNumber(item.usedByUsers) }}</td>
                <td class="text-right tabular-nums">{{ formatNumber(item.recordCount) }}</td>
                <td class="whitespace-nowrap text-right font-medium tabular-nums text-ink">
                  {{ formatYuanTight(item.totalCents) }}
                </td>
                <td>
                  <div class="flex items-center justify-end gap-2">
                    <div class="h-1.5 w-20 overflow-hidden rounded-full bg-line-soft">
                      <div
                        class="h-full rounded-full transition-all duration-500"
                        :style="{
                          width: barWidth(item.totalCents),
                          backgroundColor: item.color || '#8A9099',
                        }"
                      ></div>
                    </div>
                    <span class="w-12 text-right text-xs tabular-nums text-ink-soft">
                      {{ formatPercent(share(item.totalCents)) }}
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>
