<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  Eye,
  LoaderCircle,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  UserRound,
  X,
} from 'lucide-vue-next'
import PageHeader from '@/components/common/PageHeader.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import CategoryTag from '@/components/common/CategoryTag.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import { useAuthStore } from '@/stores/auth'
import { fetchCategoryOptions, fetchRecordDetail, fetchRecords } from '@/lib/adminApi'
import { ApiError } from '@/lib/api'
import { isValidDateString } from '@/lib/date'
import { formatDateTime, formatNumber, formatYuan, formatYuanTight, parseYuanInput } from '@/lib/format'
import type { CategoryOption, RecordItem, RecordsData } from '@/types/api'

const PAGE_SIZE = 20

interface AppliedFilters {
  userId: string
  account: string
  categoryId: string
  from: string
  to: string
  minAmountCents: number | null
  maxAmountCents: number | null
  keyword: string
}

const EMPTY_APPLIED: AppliedFilters = {
  userId: '',
  account: '',
  categoryId: '',
  from: '',
  to: '',
  minAmountCents: null,
  maxAmountCents: null,
  keyword: '',
}

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const lockedUserId = ref('')
const lockedAccount = ref('')

const account = ref('')
const categoryId = ref('')
const from = ref('')
const to = ref('')
const minYuan = ref('')
const maxYuan = ref('')
const keyword = ref('')
const filterError = ref('')

const applied = ref<AppliedFilters>({ ...EMPTY_APPLIED })
const page = ref(1)

const categoryOptions = ref<CategoryOption[]>([])

const data = ref<RecordsData | null>(null)
const loading = ref(false)
const error = ref('')
let requestSeq = 0

/* 账单详情抽屉 */
const detailOpen = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const detailRecord = ref<RecordItem | null>(null)
const detailTarget = ref<{ userId: string; recordId: string; account: string } | null>(null)
let detailSeq = 0

function initFromQuery(): void {
  const rawUserId = route.query.userId
  if (typeof rawUserId === 'string' && /^[1-9]\d{0,19}$/.test(rawUserId)) {
    lockedUserId.value = rawUserId
    const rawAccount = route.query.account
    lockedAccount.value = typeof rawAccount === 'string' && rawAccount ? rawAccount : `ID ${rawUserId}`
    applied.value = { ...EMPTY_APPLIED, userId: rawUserId }
  }
}

function validateFilters(): { error: string; minCents: number | null; maxCents: number | null } {
  if ((from.value && !to.value) || (!from.value && to.value)) {
    return { error: '请同时选择消费开始日期和结束日期', minCents: null, maxCents: null }
  }
  if (from.value && !isValidDateString(from.value)) {
    return { error: '消费开始日期格式不正确', minCents: null, maxCents: null }
  }
  if (to.value && !isValidDateString(to.value)) {
    return { error: '消费结束日期格式不正确', minCents: null, maxCents: null }
  }
  if (from.value && to.value && from.value > to.value) {
    return { error: '消费开始日期不能晚于结束日期', minCents: null, maxCents: null }
  }

  let minCents: number | null = null
  let maxCents: number | null = null
  if (minYuan.value.trim() !== '') {
    minCents = parseYuanInput(minYuan.value)
    if (minCents === null) {
      return { error: '最低金额格式不正确，请输入不超过两位小数的金额', minCents: null, maxCents: null }
    }
  }
  if (maxYuan.value.trim() !== '') {
    maxCents = parseYuanInput(maxYuan.value)
    if (maxCents === null) {
      return { error: '最高金额格式不正确，请输入不超过两位小数的金额', minCents: null, maxCents: null }
    }
  }
  if (minCents !== null && maxCents !== null && minCents > maxCents) {
    return { error: '最低金额不能大于最高金额', minCents: null, maxCents: null }
  }
  return { error: '', minCents, maxCents }
}

function applyFilters(): void {
  const result = validateFilters()
  if (result.error) {
    filterError.value = result.error
    return
  }
  filterError.value = ''
  applied.value = {
    userId: lockedUserId.value,
    account: account.value.trim(),
    categoryId: categoryId.value,
    from: from.value,
    to: to.value,
    minAmountCents: result.minCents,
    maxAmountCents: result.maxCents,
    keyword: keyword.value.trim(),
  }
  page.value = 1
  void load()
}

function clearLockedUser(): void {
  lockedUserId.value = ''
  lockedAccount.value = ''
  applied.value = { ...applied.value, userId: '' }
  if (route.query.userId) {
    void router.replace({ name: 'records' })
  }
  page.value = 1
  void load()
}

function resetFilters(): void {
  lockedUserId.value = ''
  lockedAccount.value = ''
  account.value = ''
  categoryId.value = ''
  from.value = ''
  to.value = ''
  minYuan.value = ''
  maxYuan.value = ''
  keyword.value = ''
  filterError.value = ''
  applied.value = { ...EMPTY_APPLIED }
  page.value = 1
  if (route.query.userId) {
    void router.replace({ name: 'records' })
  }
  void load()
}

function onPageChange(next: number): void {
  if (next === page.value) return
  page.value = next
  void load()
}

async function load(): Promise<void> {
  const token = auth.token
  if (!token) return
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  const filters = applied.value
  try {
    const result = await fetchRecords(
      {
        page: page.value,
        pageSize: PAGE_SIZE,
        userId: filters.userId || undefined,
        account: filters.account || undefined,
        categoryId: filters.categoryId || undefined,
        from: filters.from || undefined,
        to: filters.to || undefined,
        minAmountCents: filters.minAmountCents ?? undefined,
        maxAmountCents: filters.maxAmountCents ?? undefined,
        keyword: filters.keyword || undefined,
      },
      token,
    )
    if (seq !== requestSeq) return
    data.value = result
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err instanceof ApiError ? err.message : '加载账单明细失败，请稍后重试'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

async function loadCategoryOptions(): Promise<void> {
  const token = auth.token
  if (!token) return
  try {
    const result = await fetchCategoryOptions(token)
    categoryOptions.value = result.items
  } catch {
    /* 分类选项加载失败不影响账单列表筛选 */
  }
}

function openDetail(row: RecordItem): void {
  detailTarget.value = { userId: row.userId, recordId: row.id, account: row.account }
  detailRecord.value = null
  detailError.value = ''
  detailOpen.value = true
  void loadDetail()
}

async function loadDetail(): Promise<void> {
  const token = auth.token
  const target = detailTarget.value
  if (!token || !target) return
  const seq = ++detailSeq
  detailLoading.value = true
  detailError.value = ''
  try {
    const record = await fetchRecordDetail(target.userId, target.recordId, token)
    if (seq !== detailSeq) return
    detailRecord.value = record
  } catch (err) {
    if (seq !== detailSeq) return
    detailError.value = err instanceof ApiError ? err.message : '加载账单详情失败，请稍后重试'
  } finally {
    if (seq === detailSeq) detailLoading.value = false
  }
}

function closeDetail(): void {
  detailOpen.value = false
  detailSeq += 1
  detailLoading.value = false
}

onMounted(() => {
  initFromQuery()
  void load()
  void loadCategoryOptions()
})
</script>

<template>
  <div data-testid="records-page">
    <PageHeader title="账单明细" description="只读查看全站支出账单，支持按用户、分类、日期、金额与备注筛选。">
      <button
        type="button"
        class="btn-secondary btn-sm"
        :disabled="loading"
        data-testid="records-refresh"
        @click="load"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
        {{ loading ? '刷新中' : '刷新' }}
      </button>
    </PageHeader>

    <!-- 筛选 -->
    <form class="card mb-4 p-4" novalidate @submit.prevent="applyFilters">
      <div
        v-if="lockedUserId"
        class="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-brand-100 bg-brand-50/70 px-3 py-2 text-xs text-brand-800"
        data-testid="records-locked-user"
      >
        <UserRound class="h-3.5 w-3.5" />
        <span>仅查看用户：</span>
        <span class="font-semibold">{{ lockedAccount }}</span>
        <span class="text-brand-600/70">（ID {{ lockedUserId }}）</span>
        <button
          type="button"
          class="ml-1 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-medium text-brand-700 hover:bg-brand-100"
          data-testid="records-clear-locked-user"
          @click="clearLockedUser"
        >
          <X class="h-3 w-3" /> 清除
        </button>
      </div>

      <div class="flex flex-wrap items-end gap-3">
        <div class="min-w-[170px] flex-1">
          <label for="records-account" class="field-label">用户账号</label>
          <div class="relative">
            <Search
              class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
            />
            <input
              id="records-account"
              v-model="account"
              type="text"
              class="field-input !pl-9"
              placeholder="按账号关键词筛选"
              autocomplete="off"
              data-testid="records-account"
              @input="filterError = ''"
            />
          </div>
        </div>

        <div class="w-[170px]">
          <label for="records-category" class="field-label">分类</label>
          <select
            id="records-category"
            v-model="categoryId"
            class="field-select"
            data-testid="records-category"
            @change="filterError = ''"
          >
            <option value="">全部分类</option>
            <option
              v-for="option in categoryOptions"
              :key="option.categoryId"
              :value="option.categoryId"
            >
              {{ option.icon || '🏷️' }} {{ option.name }}
            </option>
          </select>
        </div>

        <div class="w-[148px]">
          <label for="records-from" class="field-label">消费开始日期</label>
          <input
            id="records-from"
            v-model="from"
            type="date"
            class="field-input !text-xs"
            data-testid="records-from"
            @change="filterError = ''"
          />
        </div>

        <div class="w-[148px]">
          <label for="records-to" class="field-label">消费结束日期</label>
          <input
            id="records-to"
            v-model="to"
            type="date"
            class="field-input !text-xs"
            data-testid="records-to"
            @change="filterError = ''"
          />
        </div>

        <div class="w-[124px]">
          <label for="records-min" class="field-label">最低金额（元）</label>
          <input
            id="records-min"
            v-model="minYuan"
            type="text"
            inputmode="decimal"
            class="field-input tabular-nums"
            placeholder="0.00"
            autocomplete="off"
            data-testid="records-min"
            @input="filterError = ''"
          />
        </div>

        <div class="w-[124px]">
          <label for="records-max" class="field-label">最高金额（元）</label>
          <input
            id="records-max"
            v-model="maxYuan"
            type="text"
            inputmode="decimal"
            class="field-input tabular-nums"
            placeholder="不限"
            autocomplete="off"
            data-testid="records-max"
            @input="filterError = ''"
          />
        </div>

        <div class="min-w-[170px] flex-1">
          <label for="records-keyword" class="field-label">备注关键词</label>
          <input
            id="records-keyword"
            v-model="keyword"
            type="text"
            class="field-input"
            placeholder="搜索备注内容"
            autocomplete="off"
            data-testid="records-keyword"
            @input="filterError = ''"
          />
        </div>

        <div class="flex items-center gap-2">
          <button type="submit" class="btn-primary" data-testid="records-search">
            <Search class="h-4 w-4" />
            查询
          </button>
          <button type="button" class="btn-secondary" data-testid="records-reset" @click="resetFilters">
            <RotateCcw class="h-4 w-4" />
            重置
          </button>
        </div>
      </div>
      <p v-if="filterError" class="mt-2 text-xs text-danger" role="alert" data-testid="records-filter-error">
        {{ filterError }}
      </p>
    </form>

    <div class="card overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div class="flex flex-wrap items-center gap-2">
          <ReceiptText class="h-4 w-4 text-brand-500" />
          <h3 class="section-title">账单列表</h3>
          <template v-if="data">
            <span class="text-xs text-ink-faint" data-testid="records-total">
              共 {{ formatNumber(data.summary.count) }} 笔
            </span>
            <span class="badge bg-brand-50 text-brand-700" data-testid="records-summary-total">
              合计 {{ formatYuan(data.summary.totalCents) }}
            </span>
          </template>
        </div>
        <span v-if="loading && data" class="inline-flex items-center gap-1.5 text-xs text-ink-faint">
          <LoaderCircle class="h-3.5 w-3.5 animate-spin" /> 加载中
        </span>
      </div>

      <div v-if="loading && !data" class="space-y-3 p-5">
        <div v-for="i in 7" :key="i" class="flex items-center gap-4">
          <div class="skeleton h-4 w-24"></div>
          <div class="skeleton h-4 w-28"></div>
          <div class="skeleton h-6 w-24"></div>
          <div class="skeleton h-4 flex-1"></div>
          <div class="skeleton h-4 w-20"></div>
        </div>
      </div>

      <StatePanel
        v-else-if="error && !data"
        state="error"
        title="加载账单明细失败"
        :description="error"
        @retry="load"
      />

      <template v-else-if="data">
        <div
          v-if="error"
          class="mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/20 bg-danger-soft px-3 py-2.5 text-sm text-danger"
          role="alert"
        >
          <span>{{ error }}</span>
          <button type="button" class="btn-secondary btn-sm" @click="load">重试</button>
        </div>

        <div v-if="data.items.length === 0" class="py-4">
          <StatePanel
            state="empty"
            title="没有找到符合条件的账单"
            description="可以调整用户、分类、日期、金额或备注关键词后重新查询。"
          >
            <button type="button" class="btn-secondary btn-sm mt-4" @click="resetFilters">
              清空筛选条件
            </button>
          </StatePanel>
        </div>

        <template v-else>
          <div class="overflow-x-auto">
            <table class="table-base min-w-[860px]" data-testid="records-table">
              <thead>
                <tr>
                  <th>消费时间</th>
                  <th>用户</th>
                  <th>分类</th>
                  <th>备注</th>
                  <th class="text-right">金额</th>
                  <th class="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="record in data.items"
                  :key="`${record.userId}-${record.id}`"
                  class="cursor-pointer"
                  @click="openDetail(record)"
                >
                  <td class="whitespace-nowrap">
                    <span class="block tabular-nums text-ink">{{ record.spendDate }}</span>
                    <span class="block text-[11px] tabular-nums text-ink-faint">
                      {{ record.recordTime || '—' }}
                    </span>
                  </td>
                  <td>
                    <RouterLink
                      :to="{ name: 'user-detail', params: { id: record.userId } }"
                      class="block max-w-[160px] truncate font-medium text-ink hover:text-brand-600"
                      @click.stop
                    >
                      {{ record.account }}
                    </RouterLink>
                    <span class="block text-[11px] tabular-nums text-ink-faint">ID {{ record.userId }}</span>
                  </td>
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
                  <td class="text-right">
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-600 transition-colors hover:bg-brand-50 hover:text-brand-700"
                      :aria-label="`查看账单 ${record.id} 详情`"
                      data-testid="record-detail-button"
                      @click.stop="openDetail(record)"
                    >
                      <Eye class="h-3.5 w-3.5" /> 详情
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="border-t border-line px-5 py-3.5">
            <PaginationBar
              :page="data.page"
              :total-pages="data.totalPages"
              :total="data.total"
              :page-size="PAGE_SIZE"
              @update:page="onPageChange"
            />
          </div>
        </template>
      </template>
    </div>

    <!-- 账单详情抽屉 -->
    <BaseModal
      :open="detailOpen"
      title="账单详情"
      :subtitle="detailTarget ? `${detailTarget.account} · ${detailTarget.recordId}` : ''"
      variant="drawer"
      @close="closeDetail"
    >
      <div v-if="detailLoading && !detailRecord" class="space-y-4" data-testid="record-drawer-loading">
        <div class="skeleton h-28 w-full rounded-2xl"></div>
        <div v-for="i in 6" :key="i" class="flex justify-between gap-4">
          <div class="skeleton h-4 w-20"></div>
          <div class="skeleton h-4 w-32"></div>
        </div>
      </div>

      <StatePanel
        v-else-if="detailError && !detailRecord"
        state="error"
        title="加载账单详情失败"
        :description="detailError"
        @retry="loadDetail"
      />

      <div v-else-if="detailRecord" data-testid="record-drawer">
        <div class="rounded-2xl bg-gradient-to-br from-brand-50 to-canvas p-5 text-center">
          <p class="text-xs text-ink-faint">支出金额</p>
          <p
            class="mt-1 text-3xl font-semibold tabular-nums tracking-tight text-ink"
            data-testid="record-drawer-amount"
          >
            {{ formatYuan(detailRecord.amount) }}
          </p>
          <div class="mt-3 flex justify-center">
            <CategoryTag
              size="sm"
              :name="detailRecord.categoryName"
              :icon="detailRecord.categoryIcon"
              :color="detailRecord.categoryColor"
            />
          </div>
        </div>

        <dl class="mt-5 divide-y divide-line-soft text-sm">
          <div class="flex items-start justify-between gap-4 py-3">
            <dt class="shrink-0 text-ink-faint">消费日期</dt>
            <dd class="text-right font-medium tabular-nums text-ink">{{ detailRecord.spendDate }}</dd>
          </div>
          <div class="flex items-start justify-between gap-4 py-3">
            <dt class="shrink-0 text-ink-faint">消费时间</dt>
            <dd class="text-right font-medium tabular-nums text-ink">
              {{ detailRecord.recordTime || '—' }}
            </dd>
          </div>
          <div class="flex items-start justify-between gap-4 py-3">
            <dt class="shrink-0 text-ink-faint">所属用户</dt>
            <dd class="min-w-0 text-right">
              <RouterLink
                :to="{ name: 'user-detail', params: { id: detailRecord.userId } }"
                class="font-medium text-brand-600 hover:text-brand-700"
                @click="closeDetail"
              >
                {{ detailRecord.account }}
              </RouterLink>
              <span class="block text-[11px] tabular-nums text-ink-faint">
                ID {{ detailRecord.userId }}
              </span>
            </dd>
          </div>
          <div class="flex items-start justify-between gap-4 py-3">
            <dt class="shrink-0 text-ink-faint">账单 ID</dt>
            <dd class="min-w-0 break-all text-right font-mono text-xs text-ink">
              {{ detailRecord.id }}
            </dd>
          </div>
          <div class="flex items-start justify-between gap-4 py-3">
            <dt class="shrink-0 text-ink-faint">分类 ID</dt>
            <dd class="min-w-0 break-all text-right font-mono text-xs text-ink">
              {{ detailRecord.categoryId }}
            </dd>
          </div>
          <div class="flex items-start justify-between gap-4 py-3">
            <dt class="shrink-0 text-ink-faint">备注</dt>
            <dd class="min-w-0 whitespace-pre-wrap break-words text-right text-ink">
              {{ detailRecord.note || '—' }}
            </dd>
          </div>
          <div class="flex items-start justify-between gap-4 py-3">
            <dt class="shrink-0 text-ink-faint">支付方式</dt>
            <dd class="text-right text-ink">{{ detailRecord.payment || '未设置' }}</dd>
          </div>
          <div class="flex items-start justify-between gap-4 py-3">
            <dt class="shrink-0 text-ink-faint">记录创建时间</dt>
            <dd class="text-right tabular-nums text-ink">{{ formatDateTime(detailRecord.createdAt) }}</dd>
          </div>
          <div class="flex items-start justify-between gap-4 py-3">
            <dt class="shrink-0 text-ink-faint">最后更新时间</dt>
            <dd class="text-right tabular-nums text-ink">{{ formatDateTime(detailRecord.updatedAt) }}</dd>
          </div>
        </dl>
      </div>

      <template #footer>
        <button type="button" class="btn-secondary" @click="closeDetail">关闭</button>
      </template>
    </BaseModal>
  </div>
</template>
