<script setup lang="ts">
import { computed, markRaw, ref, watch, type Component } from 'vue'
import { useRoute, useRouter, RouterLink, RouterView } from 'vue-router'
import {
  ChartNoAxesCombined,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  ScrollText,
  Shapes,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { accountInitial } from '@/lib/format'

interface NavItem {
  name: string
  label: string
  icon: Component
  match?: string
}

interface NavGroup {
  label: string
  items: NavItem[]
}

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const ui = useUiStore()

const mobileOpen = ref(false)

const navGroups = computed<NavGroup[]>(() => {
  const groups: NavGroup[] = [
    {
      label: '总览',
      items: [
        { name: 'dashboard', label: '数据概览', icon: markRaw(LayoutDashboard) },
        ...(auth.canAnalyze
          ? [{ name: 'analytics', label: '支出分析', icon: markRaw(ChartNoAxesCombined) }]
          : []),
      ],
    },
    {
      label: '运营',
      items: [
        { name: 'users', label: '用户管理', icon: markRaw(Users), match: 'users' },
        { name: 'records', label: '账单明细', icon: markRaw(ReceiptText) },
        ...(auth.canAnalyze
          ? [{ name: 'categories', label: '分类统计', icon: markRaw(Shapes) }]
          : []),
      ],
    },
  ]
  if (auth.isSuperAdmin) {
    groups.push({
      label: '系统',
      items: [
        { name: 'admins', label: '管理员', icon: markRaw(ShieldCheck) },
        { name: 'audit-logs', label: '审计日志', icon: markRaw(ScrollText) },
      ],
    })
  }
  return groups
})

const activeNav = computed(() => (route.meta.nav as string | undefined) ?? String(route.name ?? ''))

const pageTitle = computed(() => (route.meta.title as string | undefined) ?? '运营后台')

const adminName = computed(
  () => auth.admin?.displayName || auth.admin?.username || '管理员',
)

const adminInitial = computed(() => accountInitial(adminName.value))

const roleLabel = computed(() => auth.admin?.role.name || auth.roleCode || '')

const roleClass = computed(() => {
  switch (auth.roleCode) {
    case 'SUPER_ADMIN':
      return 'bg-brand-50 text-brand-700'
    case 'ANALYST':
      return 'bg-info-soft text-info'
    default:
      return 'bg-canvas text-ink-soft'
  }
})

const todayLabel = computed(() =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  }).format(new Date()),
)

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false
  },
)

async function handleLogout(): Promise<void> {
  const ok = await ui.confirm({
    title: '退出登录',
    description: '退出后需要重新输入账号和密码才能访问运营后台。',
    okText: '退出登录',
    danger: true,
  })
  if (!ok) return
  await auth.logout()
  ui.showToast('已退出登录')
  await router.replace({ name: 'login' })
}
</script>

<template>
  <div class="min-h-screen bg-canvas">
    <!-- 桌面侧栏 -->
    <aside
      class="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col overflow-hidden lg:flex"
      style="background: linear-gradient(180deg, #2a1922 0%, #1d1017 100%)"
      aria-label="桌面侧栏"
    >
      <div
        class="pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full opacity-30 blur-3xl"
        style="background: radial-gradient(circle, #f75588 0%, transparent 70%)"
        aria-hidden="true"
      ></div>
      <div class="relative flex h-16 shrink-0 items-center gap-3 px-5">
        <span
          class="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-lg shadow-brand-900/40"
        >
          <Wallet class="h-[18px] w-[18px]" />
        </span>
        <div class="min-w-0 leading-tight">
          <p class="truncate text-[15px] font-semibold tracking-tight text-white">记账运营后台</p>
          <p class="mt-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-white/35">
            Ledger Console
          </p>
        </div>
      </div>

      <nav class="relative mt-3 flex-1 space-y-6 overflow-y-auto px-3 pb-4" aria-label="主导航">
        <div v-for="group in navGroups" :key="group.label">
          <p class="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/30">
            {{ group.label }}
          </p>
          <div class="space-y-1">
            <RouterLink
              v-for="item in group.items"
              :key="item.name"
              :to="{ name: item.name }"
              class="group relative flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors"
              :class="
                activeNav === (item.match ?? item.name)
                  ? 'bg-white/[0.09] text-white'
                  : 'text-white/55 hover:bg-white/[0.05] hover:text-white/90'
              "
              :aria-current="
                activeNav === (item.match ?? item.name) ? 'page' : undefined
              "
              :data-testid="`nav-${item.name}`"
            >
              <span
                v-if="activeNav === (item.match ?? item.name)"
                class="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-brand-400"
                aria-hidden="true"
              ></span>
              <component
                :is="item.icon"
                class="h-[18px] w-[18px] shrink-0"
                :class="
                  activeNav === (item.match ?? item.name)
                    ? 'text-brand-300'
                    : 'text-white/40 group-hover:text-white/70'
                "
              />
              <span>{{ item.label }}</span>
            </RouterLink>
          </div>
        </div>
      </nav>

      <div class="relative shrink-0 border-t border-white/[0.07] px-5 py-4">
        <div class="flex items-center gap-2.5">
          <span
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white"
          >
            {{ adminInitial }}
          </span>
          <div class="min-w-0 flex-1 leading-tight">
            <p class="truncate text-[13px] font-medium text-white/90">{{ adminName }}</p>
            <p class="mt-0.5 truncate text-[11px] text-white/40">{{ auth.admin?.username }} · {{ roleLabel }}</p>
          </div>
        </div>
        <p class="mt-3 text-[10px] leading-4 text-white/25">
          仅查看用户与支出数据 · 不修改 C 端账单
        </p>
      </div>
    </aside>

    <!-- 移动端侧栏抽屉 -->
    <Teleport to="body">
      <Transition name="fade">
        <div
          v-if="mobileOpen"
          class="fixed inset-0 z-40 bg-[#2B1B24]/45 backdrop-blur-[2px] lg:hidden"
          aria-hidden="true"
          @click="mobileOpen = false"
        ></div>
      </Transition>
      <Transition name="sidebar">
        <aside
          v-if="mobileOpen"
          class="fixed inset-y-0 left-0 z-50 flex w-[268px] flex-col lg:hidden"
          style="background: linear-gradient(180deg, #2a1922 0%, #1d1017 100%)"
          aria-label="移动端导航"
        >
          <div class="flex h-16 shrink-0 items-center justify-between px-5">
            <div class="flex items-center gap-3">
              <span
                class="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white"
              >
                <Wallet class="h-[18px] w-[18px]" />
              </span>
              <p class="text-[15px] font-semibold text-white">记账运营后台</p>
            </div>
            <button
              type="button"
              class="flex h-8 w-8 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
              aria-label="关闭导航"
              @click="mobileOpen = false"
            >
              <X class="h-4 w-4" />
            </button>
          </div>
          <nav class="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="移动端主导航">
            <div v-for="group in navGroups" :key="group.label">
              <p class="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/30">
                {{ group.label }}
              </p>
              <div class="space-y-1">
                <RouterLink
                  v-for="item in group.items"
                  :key="item.name"
                  :to="{ name: item.name }"
                  class="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors"
                  :class="
                    activeNav === (item.match ?? item.name)
                      ? 'bg-white/[0.09] text-white'
                      : 'text-white/55 hover:bg-white/[0.05] hover:text-white/90'
                  "
                  :data-testid="`nav-mobile-${item.name}`"
                  @click="mobileOpen = false"
                >
                  <component :is="item.icon" class="h-[18px] w-[18px] shrink-0" />
                  <span>{{ item.label }}</span>
                </RouterLink>
              </div>
            </div>
          </nav>
        </aside>
      </Transition>
    </Teleport>

    <div class="lg:pl-[248px]">
      <header
        class="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur-md sm:px-6 lg:px-8"
      >
        <div class="flex min-w-0 items-center gap-3">
          <button
            type="button"
            class="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-soft lg:hidden"
            aria-label="打开导航"
            data-testid="open-nav"
            @click="mobileOpen = true"
          >
            <Menu class="h-4 w-4" />
          </button>
          <div class="min-w-0">
            <h1 class="truncate text-[15px] font-semibold text-ink">{{ pageTitle }}</h1>
            <p class="hidden text-[11px] text-ink-faint sm:block">{{ todayLabel }}</p>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-2 sm:gap-3">
          <span class="badge hidden sm:inline-flex" :class="roleClass">{{ roleLabel }}</span>
          <div class="flex items-center gap-2">
            <span
              class="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700"
              aria-hidden="true"
            >
              {{ adminInitial }}
            </span>
            <span class="hidden max-w-[140px] truncate text-sm font-medium text-ink md:inline">
              {{ adminName }}
            </span>
          </div>
          <button
            type="button"
            class="btn-ghost btn-sm"
            data-testid="logout-button"
            @click="handleLogout"
          >
            <LogOut class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">退出</span>
          </button>
        </div>
      </header>

      <main class="mx-auto w-full max-w-[1480px] px-4 py-6 sm:px-6 lg:px-8">
        <RouterView />
      </main>
    </div>
  </div>
</template>
