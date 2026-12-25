import { createRouter, createWebHashHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AppShell from '@/components/layout/AppShell.vue'
import LoginView from '@/views/LoginView.vue'
import BillsView from '@/views/BillsView.vue'
import StatsView from '@/views/StatsView.vue'
import MeView from '@/views/MeView.vue'
import CategoriesView from '@/views/CategoriesView.vue'
import BackupView from '@/views/BackupView.vue'
import AboutView from '@/views/AboutView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    public?: boolean
    tab?: 'bills' | 'stats' | 'me'
    title?: string
  }
}

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { public: true, title: '登录' },
    },
    {
      path: '/',
      component: AppShell,
      children: [
        { path: '', redirect: { name: 'bills' } },
        {
          path: 'bills',
          name: 'bills',
          component: BillsView,
          meta: { tab: 'bills', title: '账单' },
        },
        {
          path: 'stats',
          name: 'stats',
          component: StatsView,
          meta: { tab: 'stats', title: '统计' },
        },
        {
          path: 'me',
          name: 'me',
          component: MeView,
          meta: { tab: 'me', title: '我的' },
        },
        {
          path: 'me/categories',
          name: 'categories',
          component: CategoriesView,
          meta: { tab: 'me', title: '分类管理' },
        },
        {
          path: 'me/backup',
          name: 'backup',
          component: BackupView,
          meta: { tab: 'me', title: '数据备份与恢复' },
        },
        {
          path: 'me/about',
          name: 'about',
          component: AboutView,
          meta: { tab: 'me', title: '关于与帮助' },
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/bills' },
  ],
  scrollBehavior(_to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    return { top: 0 }
  },
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  if (to.meta.public) {
    if (to.name === 'login' && auth.isLoggedIn) {
      const valid = await auth.verifySession()
      if (valid) return { name: 'bills' }
    }
    return true
  }
  if (!auth.isLoggedIn) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  const valid = await auth.verifySession()
  if (!valid) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  return true
})

router.afterEach((to) => {
  const title = to.meta.title
  document.title = title ? `${title} — 个人消费记账` : '个人消费记账'
})

export default router
