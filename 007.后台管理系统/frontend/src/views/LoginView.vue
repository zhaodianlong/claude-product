<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AlertCircle,
  ChartNoAxesCombined,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
  TrendingUp,
  UserRound,
  Wallet,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { ApiError } from '@/lib/api'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const ui = useUiStore()

const username = ref('')
const password = ref('')
const showPassword = ref(false)
const submitting = ref(false)
const formError = ref('')

const features = [
  { icon: UserRound, title: '用户与活跃', text: '查看注册用户、登录活跃与记账情况' },
  { icon: TrendingUp, title: '支出与趋势', text: '按时间范围汇总支出、分类与每日趋势' },
  { icon: ShieldCheck, title: '权限与审计', text: '三级角色隔离，关键操作全程留痕' },
]

function resolveRedirect(): string {
  const raw = route.query.redirect
  if (typeof raw !== 'string') return '/dashboard'
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/login')) return '/dashboard'
  return raw
}

async function handleSubmit(): Promise<void> {
  if (submitting.value) return
  formError.value = ''
  const trimmed = username.value.trim()
  if (!trimmed) {
    formError.value = '请输入管理员账号'
    return
  }
  if (!password.value) {
    formError.value = '请输入登录密码'
    return
  }
  submitting.value = true
  try {
    await auth.login(trimmed, password.value)
    ui.showToast('登录成功')
    await router.replace(resolveRedirect())
  } catch (error) {
    formError.value =
      error instanceof ApiError ? error.message : '登录失败，请稍后重试'
    password.value = ''
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="flex min-h-screen bg-canvas">
    <!-- 品牌侧 -->
    <section
      class="relative hidden w-[46%] max-w-[640px] flex-col justify-between overflow-hidden px-12 py-10 text-white lg:flex xl:px-16"
      style="background: linear-gradient(155deg, #2d1a24 0%, #1d1017 55%, #2a1420 100%)"
    >
      <div
        class="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full opacity-40 blur-3xl"
        style="background: radial-gradient(circle, #f75588 0%, transparent 70%)"
        aria-hidden="true"
      ></div>
      <div
        class="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full opacity-25 blur-3xl"
        style="background: radial-gradient(circle, #fc7b9d 0%, transparent 70%)"
        aria-hidden="true"
      ></div>

      <div class="relative flex items-center gap-3">
        <span
          class="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-900/40"
        >
          <Wallet class="h-5 w-5" />
        </span>
        <div class="leading-tight">
          <p class="text-[15px] font-semibold tracking-tight">记账运营后台</p>
          <p class="mt-0.5 text-[10px] font-medium uppercase tracking-[0.2em] text-white/35">
            Ledger Console
          </p>
        </div>
      </div>

      <div class="relative max-w-md">
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-brand-300">
          Expense Intelligence
        </p>
        <h1 class="mt-4 text-[34px] font-semibold leading-[1.25] tracking-tight xl:text-[40px]">
          看清每一笔支出，<br />读懂每一位用户。
        </h1>
        <p class="mt-4 text-sm leading-relaxed text-white/55">
          个人消费记账的独立运营后台，仅聚合用户与支出数据，不修改 C 端账单，也不触碰用户密码。
        </p>

        <ul class="mt-9 space-y-4">
          <li v-for="feature in features" :key="feature.title" class="flex items-start gap-3.5">
            <span
              class="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-brand-300"
            >
              <component :is="feature.icon" class="h-[18px] w-[18px]" />
            </span>
            <div>
              <p class="text-sm font-medium text-white/90">{{ feature.title }}</p>
              <p class="mt-0.5 text-xs leading-relaxed text-white/45">{{ feature.text }}</p>
            </div>
          </li>
        </ul>
      </div>

      <div class="relative flex items-center justify-between text-[11px] text-white/30">
        <span>个人消费记账 · 运营后台</span>
        <span class="inline-flex items-center gap-1.5">
          <ChartNoAxesCombined class="h-3.5 w-3.5" />
          只读聚合视图
        </span>
      </div>
    </section>

    <!-- 表单侧 -->
    <section class="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
      <div class="w-full max-w-[400px]">
        <div class="mb-8 flex items-center gap-3 lg:hidden">
          <span
            class="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-lg shadow-brand-200"
          >
            <Wallet class="h-5 w-5" />
          </span>
          <div class="leading-tight">
            <p class="text-[15px] font-semibold text-ink">记账运营后台</p>
            <p class="mt-0.5 text-[10px] font-medium uppercase tracking-[0.2em] text-ink-faint">
              Ledger Console
            </p>
          </div>
        </div>

        <div class="mb-7">
          <h2 class="text-[26px] font-semibold tracking-tight text-ink">欢迎回来</h2>
          <p class="mt-1.5 text-sm text-ink-faint">使用管理员账号登录运营后台</p>
        </div>

        <form class="space-y-4" novalidate @submit.prevent="handleSubmit">
          <div>
            <label for="login-username" class="field-label">管理员账号</label>
            <div class="relative">
              <UserRound
                class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
              />
              <input
                id="login-username"
                v-model="username"
                type="text"
                name="username"
                autocomplete="username"
                autocapitalize="off"
                spellcheck="false"
                class="field-input !h-11 !pl-9"
                placeholder="请输入管理员账号"
                :disabled="submitting"
                data-testid="login-username"
                @input="formError = ''"
              />
            </div>
          </div>

          <div>
            <label for="login-password" class="field-label">登录密码</label>
            <div class="relative">
              <LockKeyhole
                class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
              />
              <input
                id="login-password"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                name="password"
                autocomplete="current-password"
                class="field-input !h-11 !pl-9 !pr-10"
                placeholder="请输入登录密码"
                :disabled="submitting"
                data-testid="login-password"
                @input="formError = ''"
              />
              <button
                type="button"
                class="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-canvas hover:text-ink-soft"
                :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                :aria-pressed="showPassword"
                tabindex="-1"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" class="h-4 w-4" />
                <Eye v-else class="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            v-if="formError"
            class="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft px-3 py-2.5 text-[13px] leading-5 text-danger"
            role="alert"
            data-testid="login-error"
          >
            <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" />
            <span>{{ formError }}</span>
          </div>

          <button
            type="submit"
            class="btn-primary !h-11 w-full !text-[15px]"
            :disabled="submitting"
            data-testid="login-submit"
          >
            <LoaderCircle v-if="submitting" class="h-4 w-4 animate-spin" />
            {{ submitting ? '登录中…' : '登录' }}
          </button>
        </form>

        <div class="mt-6 rounded-xl border border-line bg-surface px-4 py-3 text-xs leading-relaxed text-ink-faint">
          <p class="font-medium text-ink-soft">安全提示</p>
          <p class="mt-1">
            连续输错密码会临时锁定账号，登录状态保存在当前浏览器会话中。管理员账号由系统管理员通过命令行创建。
          </p>
        </div>

        <p class="mt-8 text-center text-[11px] text-ink-faint">
          © {{ new Date().getFullYear() }} 个人消费记账 · 运营后台
        </p>
      </div>
    </section>
  </div>
</template>
