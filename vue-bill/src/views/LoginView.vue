<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '@/components/common/AppIcon.vue'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()

const account = ref('')
const password = ref('')
const showPassword = ref(false)
const accountError = ref(false)
const passwordError = ref(false)
const submitting = ref(false)
const submitError = ref('')

function onAccountInput(): void {
  if (account.value.trim()) accountError.value = false
  submitError.value = ''
}

function onPasswordInput(): void {
  if (password.value) passwordError.value = false
  submitError.value = ''
}

function togglePassword(): void {
  showPassword.value = !showPassword.value
}

function forgotPassword(): void {
  ui.showToast('暂未开放自助找回密码，请联系管理员')
}

function safeRedirect(): string {
  const target = route.query.redirect
  if (typeof target !== 'string') return '/bills'
  if (!target.startsWith('/') || target.startsWith('//')) return '/bills'
  if (target === '/login' || target.startsWith('/login?')) return '/bills'
  return target
}

async function submit(): Promise<void> {
  if (submitting.value) return
  const trimmedAccount = account.value.trim()
  accountError.value = !trimmedAccount
  passwordError.value = !password.value
  if (accountError.value || passwordError.value) return

  submitting.value = true
  submitError.value = ''
  try {
    await auth.login(trimmedAccount, password.value)
    ui.showToast('登录成功')
    await router.replace(safeRedirect())
  } catch (error) {
    submitError.value =
      error instanceof Error && error.message ? error.message : '登录失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <main class="min-h-screen max-w-[480px] mx-auto bg-light-surface px-lg py-2xl flex flex-col justify-center gap-2xl">
    <header class="flex flex-col items-center text-center gap-md">
      <div
        class="w-16 h-16 rounded-lg bg-pink-500 text-light-on-fab flex items-center justify-center"
        style="box-shadow: 0 10px 24px rgba(247, 85, 136, 0.3)"
      >
        <AppIcon name="savings" class="text-[32px]" />
      </div>
      <div class="flex flex-col gap-xs">
        <h1 class="font-headline text-headline-lg text-light-on-surface">个人消费记账</h1>
        <p class="font-body text-body-md text-light-on-surface-variant">
          欢迎回来，登录后继续记录日常消费
        </p>
      </div>
    </header>

    <article class="bg-light-surface-card rounded-lg p-2xl" style="box-shadow: 0 8px 24px rgba(247, 85, 136, 0.12)">
      <form class="flex flex-col gap-lg" novalidate @submit.prevent="submit">
        <div class="flex flex-col gap-xs">
          <label for="input-account" class="sr-only">账号</label>
          <div
            class="rounded-md px-lg py-md border bg-light-surface-card flex items-center gap-sm transition-colors duration-state-change"
            :class="accountError ? 'border-danger' : 'border-divider focus-within:border-pink-500'"
          >
            <AppIcon name="person" class="text-[20px] text-light-on-surface-variant shrink-0" />
            <input
              id="input-account"
              v-model="account"
              name="account"
              type="text"
              autocomplete="username"
              placeholder="请输入账号或手机号"
              :aria-invalid="accountError"
              aria-describedby="account-error"
              class="w-full min-w-0 bg-transparent border-0 p-0 focus:outline-none focus:ring-0 font-title text-title-md text-light-on-surface placeholder:text-light-outline"
              @input="onAccountInput"
            />
          </div>
          <p
            v-if="accountError"
            id="account-error"
            class="font-body text-body-md text-danger flex items-center gap-xs"
            role="alert"
          >
            <AppIcon name="error" class="text-[16px]" />
            <span>请输入账号</span>
          </p>
        </div>

        <div class="flex flex-col gap-xs">
          <label for="input-password" class="sr-only">密码</label>
          <div
            class="rounded-md pl-lg pr-xs py-xs border bg-light-surface-card flex items-center gap-sm transition-colors duration-state-change"
            :class="passwordError ? 'border-danger' : 'border-divider focus-within:border-pink-500'"
          >
            <AppIcon name="lock" class="text-[20px] text-light-on-surface-variant shrink-0" />
            <input
              id="input-password"
              v-model="password"
              name="password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
              placeholder="请输入密码"
              :aria-invalid="passwordError"
              aria-describedby="password-error"
              class="w-full min-w-0 bg-transparent border-0 p-0 focus:outline-none focus:ring-0 font-title text-title-md text-light-on-surface placeholder:text-light-outline"
              @input="onPasswordInput"
            />
            <button
              type="button"
              :aria-label="showPassword ? '隐藏密码' : '显示密码'"
              :aria-pressed="showPassword"
              class="w-11 h-11 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-pink-100 shrink-0 transition-colors duration-state-change"
              @click="togglePassword"
            >
              <AppIcon :name="showPassword ? 'visibility' : 'visibility_off'" class="text-[20px]" />
            </button>
          </div>
          <div class="flex items-center justify-between gap-sm pt-xs">
            <p
              v-if="passwordError"
              id="password-error"
              class="font-body text-body-md text-danger flex items-center gap-xs"
              role="alert"
            >
              <AppIcon name="error" class="text-[16px]" />
              <span>请输入密码</span>
            </p>
            <button
              type="button"
              class="ml-auto font-label text-label-sm text-pink-700 hover:underline shrink-0"
              @click="forgotPassword"
            >
              忘记密码？
            </button>
          </div>
        </div>

        <div
          v-if="submitError"
          role="alert"
          class="bg-danger-container rounded-md px-md py-sm flex items-start gap-sm"
        >
          <AppIcon name="error" class="text-[20px] text-danger shrink-0" />
          <p class="font-body text-body-md text-on-danger-container break-words">{{ submitError }}</p>
        </div>

        <button
          type="submit"
          :disabled="submitting"
          :aria-busy="submitting"
          class="mt-sm w-full h-12 rounded-full bg-light-primary text-light-on-primary inline-flex items-center justify-center hover:bg-light-primary-hover active:bg-light-primary-hover active:scale-[0.97] disabled:opacity-60 disabled:active:scale-100 disabled:cursor-not-allowed transition-transform duration-state-change ease-state-change"
        >
          <span class="font-label text-label-lg">{{ submitting ? '登录中…' : '登 录' }}</span>
        </button>
      </form>
    </article>

    <footer class="text-center">
      <p class="font-label text-label-sm text-light-on-surface-variant">
        个人消费记账 V1.0 · 数据保存在本机
      </p>
    </footer>
  </main>
</template>
