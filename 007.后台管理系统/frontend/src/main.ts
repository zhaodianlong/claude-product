import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { setUnauthorizedHandler } from './lib/api'
import { useAuthStore } from './stores/auth'
import { useUiStore } from './stores/ui'
import './styles/main.css'

const app = createApp(App)
const pinia = createPinia()
app.use(pinia)
app.use(router)

// 运行中任一接口返回 401 时：延迟到当前微任务后清理会话并回到登录页（避免与路由守卫的校验重复处理）
setUnauthorizedHandler(() => {
  window.setTimeout(() => {
    const auth = useAuthStore(pinia)
    if (!auth.session) return
    const ui = useUiStore(pinia)
    auth.clearSession()
    const current = router.currentRoute.value
    if (current.name !== 'login') {
      ui.showToast('登录状态已失效，请重新登录', 'danger')
      void router.replace({
        name: 'login',
        query:
          current.fullPath && current.fullPath !== '/'
            ? { redirect: current.fullPath }
            : undefined,
      })
    }
  }, 0)
})

app.mount('#app')
