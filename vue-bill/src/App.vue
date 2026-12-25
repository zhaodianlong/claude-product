<script setup lang="ts">
import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ToastHost from '@/components/common/ToastHost.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { useAuthStore } from '@/stores/auth'
import { useRemoteLedgerStore } from '@/stores/ledgerRemote'
import { useUiStore } from '@/stores/ui'

const auth = useAuthStore()
const remoteLedger = useRemoteLedgerStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()

// 退出登录或登录态失效（例如接口返回 401）时，清理后端缓存并回到登录页
watch(
  () => auth.isLoggedIn,
  (loggedIn) => {
    if (loggedIn) return
    remoteLedger.reset()
    ui.closeRecord()
    if (route.meta.public !== true) {
      void router.replace({ name: 'login' })
    }
  },
)
</script>

<template>
  <RouterView />
  <ToastHost />
  <ConfirmDialog />
</template>
