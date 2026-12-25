<script setup lang="ts">
import { computed, markRaw, onMounted, reactive, ref, type Component } from 'vue'
import { useRouter } from 'vue-router'
import {
  AlertCircle,
  Eye,
  KeyRound,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-vue-next'
import PageHeader from '@/components/common/PageHeader.vue'
import StatePanel from '@/components/common/StatePanel.vue'
import BaseModal from '@/components/common/BaseModal.vue'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { createAdmin, fetchAdmins, resetAdminPassword, updateAdmin } from '@/lib/adminApi'
import { ApiError } from '@/lib/api'
import type { AdminInfo, AdminRole } from '@/types/api'
import { accountInitial, formatDateTime } from '@/lib/format'

const auth = useAuthStore()
const ui = useUiStore()
const router = useRouter()

const admins = ref<AdminInfo[]>([])
const roles = ref<AdminRole[]>([])
const loaded = ref(false)
const loading = ref(false)
const error = ref('')
let requestSeq = 0

const roleIcons: Record<string, Component> = {
  SUPER_ADMIN: markRaw(ShieldCheck),
  ANALYST: markRaw(TrendingUp),
  VIEWER: markRaw(Eye),
}

function roleIcon(code: string): Component {
  return roleIcons[code] ?? ShieldCheck
}

function roleClass(code: string): string {
  if (code === 'SUPER_ADMIN') return 'bg-brand-50 text-brand-700'
  if (code === 'ANALYST') return 'bg-info-soft text-info'
  return 'bg-canvas text-ink-soft'
}

function statusClass(status: string | undefined): string {
  return status === 'ACTIVE' ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
}

function statusLabel(status: string | undefined): string {
  return status === 'ACTIVE' ? '启用' : '已禁用'
}

const roleCounts = computed<Record<string, number>>(() => {
  const counts: Record<string, number> = {}
  for (const admin of admins.value) {
    counts[admin.role.code] = (counts[admin.role.code] ?? 0) + 1
  }
  return counts
})

function roleDescription(code: string): string {
  return roles.value.find((role) => role.code === code)?.description ?? ''
}

/* ---------------- 列表 ---------------- */
async function load(): Promise<void> {
  const token = auth.token
  if (!token) return
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  try {
    const result = await fetchAdmins(token)
    if (seq !== requestSeq) return
    admins.value = result.admins
    roles.value = result.roles
    loaded.value = true
  } catch (err) {
    if (seq !== requestSeq) return
    error.value = err instanceof ApiError ? err.message : '加载管理员列表失败，请稍后重试'
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

/* ---------------- 新增 ---------------- */
const createOpen = ref(false)
const createSubmitting = ref(false)
const createError = ref('')
const createForm = reactive({
  username: '',
  displayName: '',
  roleCode: 'VIEWER',
  password: '',
})

const createRoleHint = computed(() => roleDescription(createForm.roleCode))

function openCreate(): void {
  createForm.username = ''
  createForm.displayName = ''
  createForm.roleCode = roles.value.some((role) => role.code === 'VIEWER')
    ? 'VIEWER'
    : (roles.value[0]?.code ?? 'VIEWER')
  createForm.password = ''
  createError.value = ''
  createOpen.value = true
}

function closeCreate(): void {
  if (createSubmitting.value) return
  createOpen.value = false
}

async function submitCreate(): Promise<void> {
  if (createSubmitting.value) return
  createError.value = ''
  const username = createForm.username.trim()
  const displayName = createForm.displayName.trim()
  if (username.length < 3 || username.length > 64 || /\s/.test(username)) {
    createError.value = '用户名需为 3 到 64 个不含空白的字符'
    return
  }
  if (displayName.length > 64) {
    createError.value = '显示名称不能超过 64 个字符'
    return
  }
  if (!createForm.roleCode) {
    createError.value = '请选择角色'
    return
  }
  if (createForm.password.length < 12 || createForm.password.length > 128) {
    createError.value = '初始密码长度需为 12 到 128 位'
    return
  }
  const token = auth.token
  if (!token) return
  createSubmitting.value = true
  try {
    const result = await createAdmin(
      {
        username,
        password: createForm.password,
        displayName: displayName || null,
        roleCode: createForm.roleCode,
      },
      token,
    )
    createOpen.value = false
    ui.showToast(`管理员 ${result.admin.username} 已创建`)
    await load()
  } catch (err) {
    createError.value = err instanceof ApiError ? err.message : '创建管理员失败，请稍后重试'
  } finally {
    createSubmitting.value = false
  }
}

/* ---------------- 编辑 ---------------- */
const editOpen = ref(false)
const editSubmitting = ref(false)
const editError = ref('')
const editing = ref<AdminInfo | null>(null)
const editForm = reactive({
  displayName: '',
  roleCode: '',
  status: 'ACTIVE' as 'ACTIVE' | 'DISABLED',
})

const isEditingSelf = computed(() => editing.value !== null && editing.value.id === auth.admin?.id)

function openEdit(admin: AdminInfo): void {
  editing.value = admin
  editForm.displayName = admin.displayName ?? ''
  editForm.roleCode = admin.role.code
  editForm.status = admin.status ?? 'ACTIVE'
  editError.value = ''
  editOpen.value = true
}

function closeEdit(): void {
  if (editSubmitting.value) return
  editOpen.value = false
}

async function submitEdit(): Promise<void> {
  if (editSubmitting.value || !editing.value) return
  editError.value = ''
  const displayName = editForm.displayName.trim()
  if (displayName.length > 64) {
    editError.value = '显示名称不能超过 64 个字符'
    return
  }
  if (!editForm.roleCode) {
    editError.value = '请选择角色'
    return
  }
  const token = auth.token
  if (!token) return
  const targetId = editing.value.id
  const self = targetId === auth.admin?.id
  editSubmitting.value = true
  try {
    const result = await updateAdmin(
      targetId,
      {
        displayName: displayName || null,
        roleCode: editForm.roleCode,
        status: editForm.status,
      },
      token,
    )
    const updated = result.admin
    editOpen.value = false

    if (self && updated.status === 'DISABLED') {
      await auth.logout()
      ui.showToast('当前账号已被禁用，请重新登录', 'danger')
      await router.replace({ name: 'login' })
      return
    }
    if (self && updated.role.code !== auth.roleCode) {
      await auth.logout()
      ui.showToast('当前账号角色已变更，请重新登录')
      await router.replace({ name: 'login' })
      return
    }
    if (self) auth.patchAdmin(updated)
    ui.showToast('管理员信息已更新')
    await load()
  } catch (err) {
    editError.value = err instanceof ApiError ? err.message : '更新管理员失败，请稍后重试'
  } finally {
    editSubmitting.value = false
  }
}

/* ---------------- 重置密码 ---------------- */
const resetOpen = ref(false)
const resetSubmitting = ref(false)
const resetError = ref('')
const resetTarget = ref<AdminInfo | null>(null)
const resetForm = reactive({ password: '', confirm: '' })

const isResettingSelf = computed(
  () => resetTarget.value !== null && resetTarget.value.id === auth.admin?.id,
)

function openReset(admin: AdminInfo): void {
  resetTarget.value = admin
  resetForm.password = ''
  resetForm.confirm = ''
  resetError.value = ''
  resetOpen.value = true
}

function closeReset(): void {
  if (resetSubmitting.value) return
  resetOpen.value = false
}

async function submitReset(): Promise<void> {
  if (resetSubmitting.value || !resetTarget.value) return
  resetError.value = ''
  if (resetForm.password.length < 12 || resetForm.password.length > 128) {
    resetError.value = '新密码长度需为 12 到 128 位'
    return
  }
  if (resetForm.password !== resetForm.confirm) {
    resetError.value = '两次输入的新密码不一致'
    return
  }
  const token = auth.token
  if (!token) return
  const targetId = resetTarget.value.id
  const self = targetId === auth.admin?.id
  resetSubmitting.value = true
  try {
    await resetAdminPassword(targetId, resetForm.password, token)
    resetOpen.value = false
    if (self) {
      await auth.logout()
      ui.showToast('密码已重置，请使用新密码重新登录')
      await router.replace({ name: 'login' })
      return
    }
    ui.showToast('密码已重置，该管理员现有会话已全部失效')
    await load()
  } catch (err) {
    resetError.value = err instanceof ApiError ? err.message : '重置密码失败，请稍后重试'
  } finally {
    resetSubmitting.value = false
  }
}

onMounted(() => void load())
</script>

<template>
  <div data-testid="admins-page">
    <PageHeader title="管理员" description="管理后台管理员账号、角色与启用状态；至少保留一名启用状态的超级管理员。">
      <button
        type="button"
        class="btn-secondary btn-sm"
        :disabled="loading"
        data-testid="admins-refresh"
        @click="load"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="loading ? 'animate-spin' : ''" />
        {{ loading ? '刷新中' : '刷新' }}
      </button>
      <button type="button" class="btn-primary btn-sm" data-testid="admin-create-open" @click="openCreate">
        <Plus class="h-4 w-4" />
        新增管理员
      </button>
    </PageHeader>

    <!-- 角色说明 -->
    <div v-if="roles.length > 0" class="mb-4 grid gap-3 sm:grid-cols-3">
      <div v-for="role in roles" :key="role.code" class="card flex items-start gap-3 p-4">
        <span
          class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
          :class="roleClass(role.code)"
        >
          <component :is="roleIcon(role.code)" class="h-[18px] w-[18px]" />
        </span>
        <div class="min-w-0">
          <p class="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
            {{ role.name }}
            <span class="badge bg-canvas font-normal text-ink-faint">
              {{ roleCounts[role.code] ?? 0 }} 人
            </span>
          </p>
          <p class="mt-1 text-xs leading-relaxed text-ink-faint">
            {{ role.description || role.code }}
          </p>
        </div>
      </div>
    </div>

    <div class="card overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
        <div class="flex items-center gap-2">
          <ShieldCheck class="h-4 w-4 text-brand-500" />
          <h3 class="section-title">管理员列表</h3>
          <span v-if="loaded" class="text-xs text-ink-faint">共 {{ admins.length }} 位</span>
        </div>
        <span v-if="loading && loaded" class="inline-flex items-center gap-1.5 text-xs text-ink-faint">
          <LoaderCircle class="h-3.5 w-3.5 animate-spin" /> 加载中
        </span>
      </div>

      <div v-if="loading && !loaded" class="space-y-3 p-5">
        <div v-for="i in 4" :key="i" class="flex items-center gap-4">
          <div class="skeleton h-9 w-9 rounded-full"></div>
          <div class="skeleton h-4 w-32"></div>
          <div class="skeleton ml-auto h-5 w-24 rounded-full"></div>
          <div class="skeleton h-4 w-32"></div>
        </div>
      </div>

      <StatePanel
        v-else-if="error && !loaded"
        state="error"
        title="加载管理员列表失败"
        :description="error"
        @retry="load"
      />

      <template v-else-if="loaded">
        <div
          v-if="error"
          class="mx-5 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger/20 bg-danger-soft px-3 py-2.5 text-sm text-danger"
          role="alert"
        >
          <span>{{ error }}</span>
          <button type="button" class="btn-secondary btn-sm" @click="load">重试</button>
        </div>

        <div v-if="admins.length === 0" class="py-4">
          <StatePanel state="empty" title="暂无管理员" />
        </div>

        <div v-else class="overflow-x-auto">
          <table class="table-base min-w-[860px]" data-testid="admins-table">
            <thead>
              <tr>
                <th>管理员</th>
                <th>角色</th>
                <th>状态</th>
                <th>最近登录</th>
                <th>创建时间</th>
                <th class="text-right">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="admin in admins" :key="admin.id" :data-testid="`admin-row-${admin.username}`">
                <td>
                  <div class="flex items-center gap-3">
                    <span
                      class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700"
                      aria-hidden="true"
                    >
                      {{ accountInitial(admin.displayName || admin.username) }}
                    </span>
                    <div class="min-w-0">
                      <p class="flex flex-wrap items-center gap-1.5 font-medium text-ink">
                        <span class="truncate">{{ admin.displayName || admin.username }}</span>
                        <span
                          v-if="admin.id === auth.admin?.id"
                          class="badge bg-brand-50 text-brand-700"
                        >
                          当前账号
                        </span>
                      </p>
                      <span class="block text-[11px] text-ink-faint">
                        {{ admin.username }} · ID {{ admin.id }}
                      </span>
                    </div>
                  </div>
                </td>
                <td>
                  <span class="badge" :class="roleClass(admin.role.code)">{{ admin.role.name }}</span>
                </td>
                <td>
                  <span class="badge" :class="statusClass(admin.status)">
                    <span
                      class="h-1.5 w-1.5 rounded-full"
                      :class="admin.status === 'ACTIVE' ? 'bg-success' : 'bg-danger'"
                      aria-hidden="true"
                    ></span>
                    {{ statusLabel(admin.status) }}
                  </span>
                </td>
                <td class="whitespace-nowrap">
                  <template v-if="admin.lastLoginAt">
                    <span class="block tabular-nums text-ink-soft">{{ formatDateTime(admin.lastLoginAt) }}</span>
                    <span class="block text-[11px] tabular-nums text-ink-faint">
                      {{ admin.lastLoginIp || '未知 IP' }}
                    </span>
                  </template>
                  <span v-else class="text-ink-faint">从未登录</span>
                </td>
                <td class="whitespace-nowrap tabular-nums">{{ formatDateTime(admin.createdAt) }}</td>
                <td class="whitespace-nowrap text-right">
                  <div class="inline-flex items-center gap-1">
                    <button
                      type="button"
                      class="btn-ghost btn-sm"
                      :data-testid="`admin-edit-${admin.username}`"
                      @click="openEdit(admin)"
                    >
                      <Pencil class="h-3.5 w-3.5" /> 编辑
                    </button>
                    <button
                      type="button"
                      class="btn-ghost btn-sm"
                      :data-testid="`admin-reset-${admin.username}`"
                      @click="openReset(admin)"
                    >
                      <KeyRound class="h-3.5 w-3.5" /> 重置密码
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <!-- 新增管理员 -->
    <BaseModal
      :open="createOpen"
      title="新增管理员"
      subtitle="创建后该管理员可立即使用用户名和初始密码登录"
      size="md"
      @close="closeCreate"
    >
      <form id="create-admin-form" class="space-y-4" novalidate @submit.prevent="submitCreate">
        <div>
          <label for="create-username" class="field-label">用户名 <span class="text-danger">*</span></label>
          <input
            id="create-username"
            v-model="createForm.username"
            type="text"
            class="field-input"
            placeholder="3-64 个字符，不含空白"
            autocomplete="off"
            spellcheck="false"
            :disabled="createSubmitting"
            data-autofocus
            data-testid="admin-create-username"
            @input="createError = ''"
          />
        </div>
        <div>
          <label for="create-display" class="field-label">显示名称</label>
          <input
            id="create-display"
            v-model="createForm.displayName"
            type="text"
            class="field-input"
            placeholder="可选，例如：运营小王"
            autocomplete="off"
            :disabled="createSubmitting"
            data-testid="admin-create-display"
            @input="createError = ''"
          />
        </div>
        <div>
          <label for="create-role" class="field-label">角色 <span class="text-danger">*</span></label>
          <select
            id="create-role"
            v-model="createForm.roleCode"
            class="field-select"
            :disabled="createSubmitting"
            data-testid="admin-create-role"
            @change="createError = ''"
          >
            <option v-for="role in roles" :key="role.code" :value="role.code">
              {{ role.name }}（{{ role.code }}）
            </option>
          </select>
          <p v-if="createRoleHint" class="mt-1.5 text-xs leading-relaxed text-ink-faint">
            {{ createRoleHint }}
          </p>
        </div>
        <div>
          <label for="create-password" class="field-label">初始密码 <span class="text-danger">*</span></label>
          <input
            id="create-password"
            v-model="createForm.password"
            type="password"
            class="field-input"
            placeholder="12-128 位"
            autocomplete="new-password"
            :disabled="createSubmitting"
            data-testid="admin-create-password"
            @input="createError = ''"
          />
          <p class="mt-1.5 text-xs text-ink-faint">长度 12-128 位，建议包含大小写字母、数字与符号。</p>
        </div>
        <div
          v-if="createError"
          class="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft px-3 py-2.5 text-[13px] leading-5 text-danger"
          role="alert"
          data-testid="admin-create-error"
        >
          <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
          <span>{{ createError }}</span>
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn-secondary" :disabled="createSubmitting" @click="closeCreate">
          取消
        </button>
        <button
          type="submit"
          form="create-admin-form"
          class="btn-primary"
          :disabled="createSubmitting"
          data-testid="admin-create-submit"
        >
          <LoaderCircle v-if="createSubmitting" class="h-4 w-4 animate-spin" />
          {{ createSubmitting ? '创建中…' : '创建管理员' }}
        </button>
      </template>
    </BaseModal>

    <!-- 编辑管理员 -->
    <BaseModal
      :open="editOpen"
      title="编辑管理员"
      :subtitle="editing ? `${editing.username} · ID ${editing.id}` : ''"
      size="md"
      @close="closeEdit"
    >
      <form id="edit-admin-form" class="space-y-4" novalidate @submit.prevent="submitEdit">
        <p
          v-if="isEditingSelf"
          class="rounded-xl border border-warning/20 bg-warning-soft px-3 py-2.5 text-xs leading-relaxed text-warning"
        >
          正在编辑当前登录账号：降级角色或禁用账号后需要重新登录；系统会阻止移除最后一名启用状态的超级管理员。
        </p>
        <div>
          <label for="edit-display" class="field-label">显示名称</label>
          <input
            id="edit-display"
            v-model="editForm.displayName"
            type="text"
            class="field-input"
            placeholder="可选，不超过 64 个字符"
            autocomplete="off"
            :disabled="editSubmitting"
            data-autofocus
            data-testid="admin-edit-display"
            @input="editError = ''"
          />
        </div>
        <div>
          <label for="edit-role" class="field-label">角色 <span class="text-danger">*</span></label>
          <select
            id="edit-role"
            v-model="editForm.roleCode"
            class="field-select"
            :disabled="editSubmitting"
            data-testid="admin-edit-role"
            @change="editError = ''"
          >
            <option v-for="role in roles" :key="role.code" :value="role.code">
              {{ role.name }}（{{ role.code }}）
            </option>
          </select>
          <p v-if="roleDescription(editForm.roleCode)" class="mt-1.5 text-xs leading-relaxed text-ink-faint">
            {{ roleDescription(editForm.roleCode) }}
          </p>
        </div>
        <div>
          <label for="edit-status" class="field-label">账号状态</label>
          <select
            id="edit-status"
            v-model="editForm.status"
            class="field-select"
            :disabled="editSubmitting"
            data-testid="admin-edit-status"
            @change="editError = ''"
          >
            <option value="ACTIVE">启用（允许登录）</option>
            <option value="DISABLED">禁用（立即撤销全部会话）</option>
          </select>
        </div>
        <div
          v-if="editError"
          class="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft px-3 py-2.5 text-[13px] leading-5 text-danger"
          role="alert"
          data-testid="admin-edit-error"
        >
          <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
          <span>{{ editError }}</span>
        </div>
      </form>
      <template #footer>
        <button type="button" class="btn-secondary" :disabled="editSubmitting" @click="closeEdit">
          取消
        </button>
        <button
          type="submit"
          form="edit-admin-form"
          class="btn-primary"
          :disabled="editSubmitting"
          data-testid="admin-edit-submit"
        >
          <LoaderCircle v-if="editSubmitting" class="h-4 w-4 animate-spin" />
          {{ editSubmitting ? '保存中…' : '保存修改' }}
        </button>
      </template>
    </BaseModal>

    <!-- 重置密码 -->
    <BaseModal
      :open="resetOpen"
      title="重置密码"
      :subtitle="resetTarget ? `${resetTarget.displayName || resetTarget.username}（${resetTarget.username}）` : ''"
      size="md"
      @close="closeReset"
    >
      <form id="reset-admin-form" class="space-y-4" novalidate @submit.prevent="submitReset">
        <p class="rounded-xl bg-canvas px-3 py-2.5 text-xs leading-relaxed text-ink-soft">
          重置密码后，该管理员<strong class="font-semibold text-ink">所有已登录会话都会立即失效</strong>，需要使用新密码重新登录。
        </p>
        <div>
          <label for="reset-password" class="field-label">新密码 <span class="text-danger">*</span></label>
          <input
            id="reset-password"
            v-model="resetForm.password"
            type="password"
            class="field-input"
            placeholder="12-128 位"
            autocomplete="new-password"
            :disabled="resetSubmitting"
            data-autofocus
            data-testid="admin-reset-password"
            @input="resetError = ''"
          />
        </div>
        <div>
          <label for="reset-confirm" class="field-label">确认新密码 <span class="text-danger">*</span></label>
          <input
            id="reset-confirm"
            v-model="resetForm.confirm"
            type="password"
            class="field-input"
            placeholder="再次输入新密码"
            autocomplete="new-password"
            :disabled="resetSubmitting"
            data-testid="admin-reset-confirm"
            @input="resetError = ''"
          />
        </div>
        <div
          v-if="resetError"
          class="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft px-3 py-2.5 text-[13px] leading-5 text-danger"
          role="alert"
          data-testid="admin-reset-error"
        >
          <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
          <span>{{ resetError }}</span>
        </div>
        <p v-if="isResettingSelf" class="text-xs leading-relaxed text-warning">
          正在重置当前登录账号的密码，重置成功后需要立即使用新密码重新登录。
        </p>
      </form>
      <template #footer>
        <button type="button" class="btn-secondary" :disabled="resetSubmitting" @click="closeReset">
          取消
        </button>
        <button
          type="submit"
          form="reset-admin-form"
          class="btn-primary"
          :disabled="resetSubmitting"
          data-testid="admin-reset-submit"
        >
          <LoaderCircle v-if="resetSubmitting" class="h-4 w-4 animate-spin" />
          {{ resetSubmitting ? '重置中…' : '确认重置' }}
        </button>
      </template>
    </BaseModal>
  </div>
</template>
