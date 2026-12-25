import { createRouter, createWebHashHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import AdminLayout from '@/components/layout/AdminLayout.vue'
import LoginView from '@/views/LoginView.vue'
import DashboardView from '@/views/DashboardView.vue'
import AnalyticsView from '@/views/AnalyticsView.vue'
import UsersView from '@/views/UsersView.vue'
import UserDetailView from '@/views/UserDetailView.vue'
import RecordsView from '@/views/RecordsView.vue'
import CategoriesView from '@/views/CategoriesView.vue'
import AdminsView from '@/views/AdminsView.vue'
import AuditLogsView from '@/views/AuditLogsView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    public?: boolean
    roles?: string[]
    /** 用于详情页高亮所属导航项 */
    nav?: string
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: LoginView,
    meta: { title: '登录', public: true },
  },
  {
    path: '/',
    component: AdminLayout,
    children: [
      { path: '', redirect: { name: 'dashboard' } },
      {
        path: 'dashboard',
        name: 'dashboard',
        component: DashboardView,
        meta: { title: '数据概览' },
      },
      {
        path: 'analytics',
        name: 'analytics',
        component: AnalyticsView,
        meta: { title: '支出分析', roles: ['SUPER_ADMIN', 'ANALYST'] },
      },
      {
        path: 'users',
        name: 'users',
        component: UsersView,
        meta: { title: '用户管理' },
      },
      {
        path: 'users/:id',
        name: 'user-detail',
        component: UserDetailView,
        meta: { title: '用户详情', nav: 'users' },
      },
      {
        path: 'records',
        name: 'records',
        component: RecordsView,
        meta: { title: '账单明细' },
      },
      {
        path: 'categories',
        name: 'categories',
        component: CategoriesView,
        meta: { title: '分类统计', roles: ['SUPER_ADMIN', 'ANALYST'] },
      },
      {
        path: 'system/admins',
        name: 'admins',
        component: AdminsView,
        meta: { title: '管理员', roles: ['SUPER_ADMIN'] },
      },
      {
        path: 'system/audit-logs',
        name: 'audit-logs',
        component: AuditLogsView,
        meta: { title: '审计日志', roles: ['SUPER_ADMIN'] },
      },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
]

export const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  const ui = useUiStore()

  if (to.meta.public) {
    if (to.name === 'login' && auth.session) {
      const restored = await auth.verifySession()
      if (restored) return { name: 'dashboard' }
    }
    return true
  }

  if (!auth.session) {
    return {
      name: 'login',
      query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : undefined,
    }
  }

  const valid = await auth.verifySession()
  if (!valid) {
    return {
      name: 'login',
      query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : undefined,
    }
  }

  const roles = to.meta.roles
  if (roles && roles.length > 0 && !roles.includes(auth.roleCode ?? '')) {
    ui.showToast('当前账号无权访问该页面', 'danger')
    return { name: 'dashboard' }
  }
  return true
})

router.afterEach((to) => {
  document.title = to.meta.title
    ? `${to.meta.title} · 运营后台`
    : '运营后台 · 个人消费记账'
})

export default router
