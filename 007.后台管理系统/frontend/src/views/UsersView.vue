<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  ArrowRight,
  LoaderCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Users,
} from 'lucide-vue-next'
import PageHeader from '@/components/common/PageHeader.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import { useAuthStore } from '@/stores/auth'
import { fetchUsers } from '@/lib/adminApi'
import { ApiError } from '@/lib/api'
import { isValidDateString } from '@/lib/date'
import type { Paginated, UserListItem } from '@/types/api'
import { accountInitial, formatDateTime, formatNumber, formatYuanTight } from '@/lib/format'

const PAGE_SIZE = 20

const auth = useAuthStore()
const router = useRouter()

const keyword = ref('')
const from = ref('')
const to = ref('')
const sort = ref<'createdAt' | 'lastLoginAt' | 'expense'>('createdAt')
const filterError = ref('')

const applied = ref({ keyword: '', from: '', to: '', sort: 'createdAt' as string })
const page = ref(1)

const data = ref<Paginated<UserListItem> | null>(null)
const loading = ref(false)
const error = ref('')
let requestSeq = 0

function validateFilters(): string {
  if ((from.value && !to.value) || (!from.value && to.value)) {
    return '请同时选择注册开始日期和结束日期'
  }
  if (from.value && !isValidDateString(from.value)) return '注册开始日期格式不正确'
  if (to.value && !isValidDateString(to.value)) return '注册结束日期格式不正确'
  if (from.value && to.value && from.value > to.value) return '注册开始日期不能晚于结束日期'
  return ''
}

function applyFilters(): void {
  const message = validateFilters()
  if (message) {
    filterError.value = message
    return
  }
  filterError.value = ''
  applied.value = {
    keyword: keyword.value.trim(),
    from: from.value,
    to: to.value,
    sort: sort.value,
  }
  page.value = 1
  void load()
}

function onSortChange(): void {
  const message = validateFilters()
  if (message) {
    filterError.value = message
    return
  }
  filterError.value = ''
  applied.value = { ...applied.value, sort: sort.value }
  page.value = 1
  void load()
}

function resetFilters(): void {
  keyword.value = ''
  from.value = ''
  to.value = ''
  sort.value = 'createdAt'
  filterError.value = ''
  applied.value = { keyword: '', from: '', to: '', sort: 'createdAt' }
  page.value = 1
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
  try {
    const result = await fetchUsers(
      {
        page: page.value,
        pageSize: PAGE_SIZE,
        keyword: applied.value.keyword || undefined,
        from: applied.value.from || undefined,
        to: applied.value.to || undefined,
        sort: applied.value.sort,
      },
      token,
    )
    if (seq !== requestSeq) return
    data.value = result
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err instanceof ApiError ? err.message : '加载用户列表失败，请稍后重试'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

function goDetail(userId: string): void {
  void router.push({ name: 'user-detail', params: { id: userId } })
}

onMounted(() => void load())
</script>

<template>
  <div data-testid="users-page">
    <PageHeader title="用户管理" description="查看注册用户、登录活跃与累计支出（只读，不含用户密码）。">
      <button
        type="button"
        class="btn-secondary btn-sm"
        :disabled="loading"
        data-testid="users-refresh"
        @click="load"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
        {{ loading ? '刷新中' : '刷新' }}
      </button>
    </PageHeader>

    <!-- 筛选 -->
    <form class="card mb-4 p-4" novalidate @submit.prevent="applyFilters">
      <div class="flex flex-wrap items-end gap-3">
        <div class="min-w-[190px] flex-[1.4]">
          <label for="users-keyword" class="field-label">用户账号 / ID</label>
          <div class="relative">
            <Search
              class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
            />
            <input
              id="users-keyword"
              v-model="keyword"
              type="text"
              class="field-input !pl-9"
              placeholder="搜索账号，或输入完整用户 ID"
              autocomplete="off"
              data-testid="users-keyword"
              @input="filterError = ''"
            />
          </div>
        </div>
        <div class="w-[150px]">
          <label for="users-from" class="field-label">注册开始日期</label>
          <input
            id="users-from"
            v-model="from"
            type="date"
            class="field-input !text-xs"
            data-testid="users-from"
            @change="filterError = ''"
          />
        </div>
        <div class="w-[150px]">
          <label for="users-to" class="field-label">注册结束日期</label>
          <input
            id="users-to"
            v-model="to"
            type="date"
            class="field-input !text-xs"
            data-testid="users-to"
            @change="filterError = ''"
          />
        </div>
        <div class="w-[150px]">
          <label for="users-sort" class="field-label">排序方式</label>
          <select
            id="users-sort"
            v-model="sort"
            class="field-select"
            data-testid="users-sort"
            @change="onSortChange"
          >
            <option value="createdAt">注册时间最新</option>
            <option value="lastLoginAt">最近登录优先</option>
            <option value="expense">累计支出最高</option>
          </select>
        </div>
        <div class="flex items-center gap-2">
          <button type="submit" class="btn-primary" data-testid="users-search">
            <Search class="h-4 w-4" />
            查询
          </button>
          <button type="button" class="btn-secondary" data-testid="users-reset" @click="resetFilters">
            <RotateCcw class="h-4 w-4" />
            重置
          </button>
        </div>
      </div>
      <p v-if="filterError" class="mt-2 text-xs text-danger" role="alert" data-testid="users-filter-error">
        {{ filterError }}
      </p>
    </form>

    <div class="card overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div class="flex items-center gap-2">
          <Users class="h-4 w-4 text-brand-500" />
          <h3 class="section-title">用户列表</h3>
          <span v-if="data" class="text-xs text-ink-faint" data-testid="users-total">
            共 {{ formatNumber(data.total) }} 位用户
          </span>
        </div>
        <span v-if="loading && data" class="inline-flex items-center gap-1.5 text-xs text-ink-faint">
          <LoaderCircle class="h-3.5 w-3.5 animate-spin" /> 加载中
        </span>
        <span v-else-if="applied.keyword" class="text-xs text-ink-faint">
          当前搜索：{{ applied.keyword }}
        </span>
      </div>

      <!-- 首次加载 -->
      <div v-if="loading && !data" class="space-y-3 p-5">
        <div v-for="i in 6" :key="i" class="flex items-center gap-4">
          <div class="skeleton h-9 w-9 rounded-full"></div>
          <div class="skeleton h-4 w-32"></div>
          <div class="skeleton ml-auto h-4 w-24"></div>
          <div class="skeleton h-4 w-16"></div>
          <div class="skeleton h-4 w-20"></div>
        </div>
      </div>

      <!-- 首次失败 -->
      <StatePanel
        v-else-if="error && !data"
        state="error"
        title="加载用户列表失败"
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
            title="没有找到符合条件的用户"
            description="可以调整搜索关键词或注册日期范围后重试。"
          >
            <button type="button" class="btn-secondary btn-sm mt-4" @click="resetFilters">
              清空筛选条件
            </button>
          </StatePanel>
        </div>

        <template v-else>
          <div class="overflow-x-auto">
            <table class="table-base min-w-[780px]" data-testid="users-table">
              <thead>
                <tr>
                  <th>用户</th>
                  <th>注册时间</th>
                  <th>最近登录</th>
                  <th class="text-right">账单笔数</th>
                  <th class="text-right">累计支出</th>
                  <th class="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="user in data.items" :key="user.id">
                  <td>
                    <div class="flex items-center gap-3">
                      <span
                        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700"
                        aria-hidden="true"
                      >
                        {{ accountInitial(user.account) }}
                      </span>
                      <div class="min-w-0">
                        <RouterLink
                          :to="{ name: 'user-detail', params: { id: user.id } }"
                          class="block truncate font-medium text-ink hover:text-brand-600"
                          data-testid="user-account-link"
                        >
                          {{ user.account }}
                        </RouterLink>
                        <span class="block text-[11px] tabular-nums text-ink-faint">ID {{ user.id }}</span>
                      </div>
                    </div>
                  </td>
                  <td class="whitespace-nowrap tabular-nums">{{ formatDateTime(user.createdAt) }}</td>
                  <td class="whitespace-nowrap tabular-nums">
                    <span v-if="user.lastLoginAt">{{ formatDateTime(user.lastLoginAt) }}</span>
                    <span v-else class="text-ink-faint">从未登录</span>
                  </td>
                  <td class="text-right tabular-nums">{{ formatNumber(user.recordCount) }}</td>
                  <td class="whitespace-nowrap text-right font-medium tabular-nums text-ink">
                    {{ formatYuanTight(user.totalCents) }}
                  </td>
                  <td class="text-right">
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-600 transition-colors hover:bg-brand-50 hover:text-brand-700"
                      :aria-label="`查看 ${user.account} 的详情`"
                      data-testid="user-detail-button"
                      @click="goDetail(user.id)"
                    >
                      详情 <ArrowRight class="h-3.5 w-3.5" />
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
  </div>
</template>
