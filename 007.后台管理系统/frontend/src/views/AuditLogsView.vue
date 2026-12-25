<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Eye, LoaderCircle, RefreshCw, RotateCcw, ScrollText, Search } from 'lucide-vue-next'
import PageHeader from '@/components/common/PageHeader.vue'
import PaginationBar from '@/components/common/PaginationBar.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import { useAuthStore } from '@/stores/auth'
import { fetchAdmins, fetchAuditLogs } from '@/lib/adminApi'
import { ApiError } from '@/lib/api'
import { isValidDateString } from '@/lib/date'
import type { AdminInfo, AuditLogItem, Paginated } from '@/types/api'
import { accountInitial, formatDateTimeWithSeconds, formatNumber } from '@/lib/format'

const PAGE_SIZE = 20

interface AppliedFilters {
  adminId: string
  action: string
  result: string
  from: string
  to: string
}

const EMPTY_APPLIED: AppliedFilters = { adminId: '', action: '', result: '', from: '', to: '' }

const ACTION_LABELS: Record<string, string> = {
  LOGIN_SUCCESS: '登录成功',
  LOGIN_FAILED: '登录失败',
  LOGOUT: '退出登录',
  CREATE_ADMIN: '创建管理员',
  UPDATE_ADMIN: '修改管理员',
  RESET_ADMIN_PASSWORD: '重置管理员密码',
}

const ACTION_OPTIONS = Object.keys(ACTION_LABELS)

const RESULT_LABELS: Record<string, string> = {
  SUCCESS: '成功',
  FAILURE: '失败',
  DENIED: '拒绝访问',
}

const RESULT_OPTIONS = Object.keys(RESULT_LABELS)

function actionLabel(action: string): string {
  return ACTION_LABELS[action] ?? action
}

function actionClass(action: string): string {
  if (action === 'LOGIN_SUCCESS' || action === 'CREATE_ADMIN') return 'bg-success-soft text-success'
  if (action === 'LOGIN_FAILED') return 'bg-danger-soft text-danger'
  if (action === 'UPDATE_ADMIN') return 'bg-info-soft text-info'
  if (action === 'RESET_ADMIN_PASSWORD') return 'bg-warning-soft text-warning'
  return 'bg-canvas text-ink-soft'
}

function resultLabel(result: string): string {
  return RESULT_LABELS[result] ?? result
}

function resultClass(result: string): string {
  if (result === 'SUCCESS') return 'bg-success-soft text-success'
  if (result === 'DENIED') return 'bg-warning-soft text-warning'
  return 'bg-danger-soft text-danger'
}

const auth = useAuthStore()

const adminId = ref('')
const action = ref('')
const result = ref('')
const from = ref('')
const to = ref('')
const filterError = ref('')

const applied = ref<AppliedFilters>({ ...EMPTY_APPLIED })
const page = ref(1)

const admins = ref<AdminInfo[]>([])
const data = ref<Paginated<AuditLogItem> | null>(null)
const loading = ref(false)
const error = ref('')
let requestSeq = 0

/* 详情弹窗 */
const detailOpen = ref(false)
const detailLog = ref<AuditLogItem | null>(null)

const detailJson = computed(() => {
  const detail = detailLog.value?.detail
  if (detail === null || detail === undefined) return ''
  if (typeof detail === 'string') {
    try {
      return JSON.stringify(JSON.parse(detail), null, 2)
    } catch {
      return detail
    }
  }
  return JSON.stringify(detail, null, 2)
})

function validateFilters(): string {
  if ((from.value && !to.value) || (!from.value && to.value)) {
    return '请同时选择开始日期和结束日期'
  }
  if (from.value && !isValidDateString(from.value)) return '开始日期格式不正确'
  if (to.value && !isValidDateString(to.value)) return '结束日期格式不正确'
  if (from.value && to.value && from.value > to.value) return '开始日期不能晚于结束日期'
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
    adminId: adminId.value,
    action: action.value,
    result: result.value,
    from: from.value,
    to: to.value,
  }
  page.value = 1
  void load()
}

function resetFilters(): void {
  adminId.value = ''
  action.value = ''
  result.value = ''
  from.value = ''
  to.value = ''
  filterError.value = ''
  applied.value = { ...EMPTY_APPLIED }
  page.value = 1
  void load()
}

function onPageChange(next: number): void {
  if (next === page.value) return
  page.value = next
  void load()
}

function openDetail(log: AuditLogItem): void {
  detailLog.value = log
  detailOpen.value = true
}

function closeDetail(): void {
  detailOpen.value = false
}

async function load(): Promise<void> {
  const token = auth.token
  if (!token) return
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  const filters = applied.value
  try {
    const response = await fetchAuditLogs(
      {
        page: page.value,
        pageSize: PAGE_SIZE,
        adminId: filters.adminId || undefined,
        action: filters.action || undefined,
        result: filters.result || undefined,
        from: filters.from || undefined,
        to: filters.to || undefined,
      },
      token,
    )
    if (seq !== requestSeq) return
    data.value = response
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err instanceof ApiError ? err.message : '加载审计日志失败，请稍后重试'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

async function loadAdmins(): Promise<void> {
  const token = auth.token
  if (!token) return
  try {
    const response = await fetchAdmins(token)
    admins.value = response.admins
  } catch {
    /* 管理员下拉加载失败不影响日志列表 */
  }
}

onMounted(() => {
  void load()
  void loadAdmins()
})
</script>

<template>
  <div data-testid="audit-logs-page">
    <PageHeader title="审计日志" description="追加记录管理员登录、退出及账号变更等关键操作，仅超级管理员可见。">
      <button
        type="button"
        class="btn-secondary btn-sm"
        :disabled="loading"
        data-testid="audit-refresh"
        @click="load"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
        {{ loading ? '刷新中' : '刷新' }}
      </button>
    </PageHeader>

    <!-- 筛选 -->
    <form class="card mb-4 p-4" novalidate @submit.prevent="applyFilters">
      <div class="flex flex-wrap items-end gap-3">
        <div class="min-w-[160px] flex-1">
          <label for="audit-admin" class="field-label">管理员</label>
          <select
            id="audit-admin"
            v-model="adminId"
            class="field-select"
            data-testid="audit-admin"
            @change="filterError = ''"
          >
            <option value="">全部管理员</option>
            <option v-for="admin in admins" :key="admin.id" :value="admin.id">
              {{ admin.displayName || admin.username }}（{{ admin.username }}）
            </option>
          </select>
        </div>
        <div class="w-[170px]">
          <label for="audit-action" class="field-label">动作</label>
          <select
            id="audit-action"
            v-model="action"
            class="field-select"
            data-testid="audit-action"
            @change="filterError = ''"
          >
            <option value="">全部动作</option>
            <option v-for="item in ACTION_OPTIONS" :key="item" :value="item">
              {{ actionLabel(item) }}（{{ item }}）
            </option>
          </select>
        </div>
        <div class="w-[130px]">
          <label for="audit-result" class="field-label">结果</label>
          <select
            id="audit-result"
            v-model="result"
            class="field-select"
            data-testid="audit-result"
            @change="filterError = ''"
          >
            <option value="">全部结果</option>
            <option v-for="item in RESULT_OPTIONS" :key="item" :value="item">
              {{ resultLabel(item) }}
            </option>
          </select>
        </div>
        <div class="w-[148px]">
          <label for="audit-from" class="field-label">开始日期</label>
          <input
            id="audit-from"
            v-model="from"
            type="date"
            class="field-input !text-xs"
            data-testid="audit-from"
            @change="filterError = ''"
          />
        </div>
        <div class="w-[148px]">
          <label for="audit-to" class="field-label">结束日期</label>
          <input
            id="audit-to"
            v-model="to"
            type="date"
            class="field-input !text-xs"
            data-testid="audit-to"
            @change="filterError = ''"
          />
        </div>
        <div class="flex items-center gap-2">
          <button type="submit" class="btn-primary" data-testid="audit-search">
            <Search class="h-4 w-4" />
            查询
          </button>
          <button type="button" class="btn-secondary" data-testid="audit-reset" @click="resetFilters">
            <RotateCcw class="h-4 w-4" />
            重置
          </button>
        </div>
      </div>
      <p v-if="filterError" class="mt-2 text-xs text-danger" role="alert" data-testid="audit-filter-error">
        {{ filterError }}
      </p>
    </form>

    <div class="card overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div class="flex items-center gap-2">
          <ScrollText class="h-4 w-4 text-brand-500" />
          <h3 class="section-title">操作记录</h3>
          <span v-if="data" class="text-xs text-ink-faint" data-testid="audit-total">
            共 {{ formatNumber(data.total) }} 条
          </span>
        </div>
        <span v-if="loading && data" class="inline-flex items-center gap-1.5 text-xs text-ink-faint">
          <LoaderCircle class="h-3.5 w-3.5 animate-spin" /> 加载中
        </span>
        <span v-else class="hidden text-[11px] text-ink-faint sm:inline">
          日志为追加写入，不提供修改或删除接口
        </span>
      </div>

      <div v-if="loading && !data" class="space-y-3 p-5">
        <div v-for="i in 7" :key="i" class="flex items-center gap-4">
          <div class="skeleton h-4 w-36"></div>
          <div class="skeleton h-4 w-24"></div>
          <div class="skeleton h-5 w-24 rounded-full"></div>
          <div class="skeleton h-4 w-20"></div>
          <div class="skeleton ml-auto h-4 w-16"></div>
        </div>
      </div>

      <StatePanel
        v-else-if="error && !data"
        state="error"
        title="加载审计日志失败"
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
            title="没有符合条件的审计日志"
            description="调整管理员、动作、结果或日期范围后重新查询。"
          >
            <button type="button" class="btn-secondary btn-sm mt-4" @click="resetFilters">
              清空筛选条件
            </button>
          </StatePanel>
        </div>

        <template v-else>
          <div class="overflow-x-auto">
            <table class="table-base min-w-[980px]" data-testid="audit-table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>管理员</th>
                  <th>动作</th>
                  <th>结果</th>
                  <th>操作对象</th>
                  <th>IP / 终端</th>
                  <th class="text-right">详情</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="log in data.items" :key="log.id" data-testid="audit-row">
                  <td class="whitespace-nowrap tabular-nums">
                    {{ formatDateTimeWithSeconds(log.createdAt) }}
                  </td>
                  <td>
                    <div class="flex items-center gap-2">
                      <span
                        class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-canvas text-[11px] font-semibold text-ink-soft"
                        aria-hidden="true"
                      >
                        {{ accountInitial(log.adminUsername || '?') }}
                      </span>
                      <div class="min-w-0">
                        <span class="block max-w-[140px] truncate font-medium text-ink">
                          {{ log.adminUsername || '未知/未登录' }}
                        </span>
                        <span class="block text-[11px] text-ink-faint">
                          {{ log.adminUserId ? `ID ${log.adminUserId}` : '无账号 ID' }}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span class="badge" :class="actionClass(log.action)">{{ actionLabel(log.action) }}</span>
                    <span class="mt-1 block font-mono text-[10px] text-ink-faint">{{ log.action }}</span>
                  </td>
                  <td>
                    <span class="badge" :class="resultClass(log.result)">{{ resultLabel(log.result) }}</span>
                  </td>
                  <td>
                    <template v-if="log.targetType || log.targetId">
                      <span class="block text-xs font-medium text-ink-soft">
                        {{ log.targetType || '—' }}
                      </span>
                      <span class="block text-[11px] tabular-nums text-ink-faint">
                        {{ log.targetId ? `#${log.targetId}` : '—' }}
                      </span>
                    </template>
                    <span v-else class="text-ink-faint">—</span>
                  </td>
                  <td>
                    <span class="block text-xs tabular-nums text-ink-soft">{{ log.ipAddress || '—' }}</span>
                    <span
                      class="block max-w-[200px] truncate text-[11px] text-ink-faint"
                      :title="log.userAgent || ''"
                    >
                      {{ log.userAgent || '—' }}
                    </span>
                  </td>
                  <td class="text-right">
                    <button
                      v-if="log.detail !== null && log.detail !== undefined"
                      type="button"
                      class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-600 transition-colors hover:bg-brand-50 hover:text-brand-700"
                      data-testid="audit-detail-button"
                      @click="openDetail(log)"
                    >
                      <Eye class="h-3.5 w-3.5" /> 查看
                    </button>
                    <span v-else class="text-xs text-ink-faint">—</span>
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

    <!-- 审计详情 -->
    <BaseModal
      :open="detailOpen"
      title="审计日志详情"
      :subtitle="detailLog ? `#${detailLog.id} · ${formatDateTimeWithSeconds(detailLog.createdAt)}` : ''"
      size="lg"
      @close="closeDetail"
    >
      <div v-if="detailLog" data-testid="audit-detail-modal">
        <dl class="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt class="text-xs text-ink-faint">管理员</dt>
            <dd class="mt-0.5 font-medium text-ink">
              {{ detailLog.adminUsername || '未知' }}
              <span class="font-normal text-ink-faint">（{{ detailLog.adminUserId ? `ID ${detailLog.adminUserId}` : '无账号 ID' }}）</span>
            </dd>
          </div>
          <div>
            <dt class="text-xs text-ink-faint">动作 / 结果</dt>
            <dd class="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span class="badge" :class="actionClass(detailLog.action)">{{ actionLabel(detailLog.action) }}</span>
              <span class="badge" :class="resultClass(detailLog.result)">{{ resultLabel(detailLog.result) }}</span>
            </dd>
          </div>
          <div>
            <dt class="text-xs text-ink-faint">操作对象</dt>
            <dd class="mt-0.5 text-ink">
              {{ detailLog.targetType || '—' }}{{ detailLog.targetId ? ` #${detailLog.targetId}` : '' }}
            </dd>
          </div>
          <div>
            <dt class="text-xs text-ink-faint">IP 地址</dt>
            <dd class="mt-0.5 tabular-nums text-ink">{{ detailLog.ipAddress || '—' }}</dd>
          </div>
          <div class="sm:col-span-2">
            <dt class="text-xs text-ink-faint">User-Agent</dt>
            <dd class="mt-0.5 break-all text-xs leading-relaxed text-ink-soft">
              {{ detailLog.userAgent || '—' }}
            </dd>
          </div>
        </dl>

        <div class="mt-5">
          <p class="mb-1.5 text-xs font-medium text-ink-soft">附加详情（JSON）</p>
          <pre
            v-if="detailJson"
            class="max-h-72 overflow-auto rounded-xl border border-line bg-canvas p-3.5 font-mono text-xs leading-relaxed text-ink-soft"
          >{{ detailJson }}</pre>
          <p v-else class="rounded-xl bg-canvas px-3.5 py-3 text-xs text-ink-faint">无附加详情</p>
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn-secondary" @click="closeDetail">关闭</button>
      </template>
    </BaseModal>
  </div>
</template>
