<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import AppIcon from '@/components/common/AppIcon.vue'
import { formatDateTime } from '@/lib/date'
import { useAuthStore } from '@/stores/auth'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'

const ledger = useLedgerStore()
const auth = useAuthStore()
const ui = useUiStore()
const router = useRouter()

const { backupReminder, lastBackupAt, recordCount } = storeToRefs(ledger)
const { account } = storeToRefs(auth)

const reminderText = computed(() => {
  const reminder = backupReminder.value
  if (!reminder) return ''
  return reminder.never
    ? `已有 ${recordCount.value} 笔账单，还没有备份过`
    : `已 ${reminder.days} 天未备份`
})

const backupSubtitle = computed(() =>
  lastBackupAt.value ? `上次备份：${formatDateTime(lastBackupAt.value)}` : '尚未备份',
)

async function logout(): Promise<void> {
  const ok = await ui.confirm({
    title: '退出登录？',
    description: '退出后需要重新输入账号和密码才能进入，本机账单数据不会丢失。',
    okText: '退出登录',
    danger: true,
  })
  if (!ok) return
  auth.logout()
  ui.showToast('已退出登录')
  void router.replace({ name: 'login' })
}
</script>

<template>
  <header class="sticky top-0 z-20 bg-light-surface px-lg pt-md pb-sm flex items-center justify-between min-h-[60px]">
    <h1 class="font-headline text-headline-lg text-light-on-surface px-xs">我的</h1>
  </header>

  <main class="flex-1 px-lg flex flex-col gap-xl">
    <section v-if="backupReminder" aria-label="备份提醒">
      <RouterLink
        to="/me/backup"
        class="bg-warning-container rounded-lg p-lg flex items-center justify-between gap-md hover:opacity-95 active:scale-[0.99] transition-transform duration-state-change"
      >
        <div class="flex items-center gap-sm min-w-0">
          <AppIcon name="schedule" class="text-[24px] text-warning shrink-0" />
          <span class="font-label text-label-md text-on-warning-container truncate">
            {{ reminderText }}
          </span>
        </div>
        <span class="font-label text-label-md text-pink-700 shrink-0">去备份 ›</span>
      </RouterLink>
    </section>

    <section aria-label="功能与设置">
      <nav aria-label="我的菜单">
        <ul class="bg-light-surface-card rounded-lg divide-y divide-divider overflow-hidden card-shadow">
          <li>
            <RouterLink
              to="/me/categories"
              class="px-lg py-md min-h-[60px] flex items-center justify-between gap-md hover:bg-pink-50 active:bg-pink-200 transition-colors duration-state-change"
            >
              <div class="flex items-center gap-md min-w-0">
                <div class="w-10 h-10 rounded-md bg-pink-100 flex items-center justify-center shrink-0">
                  <AppIcon name="category" class="text-[24px] text-pink-600" />
                </div>
                <div class="min-w-0">
                  <div class="font-title text-title-md text-light-on-surface">分类管理</div>
                  <div class="font-body text-body-md text-light-on-surface-variant">
                    {{ ledger.categories.length }} 个消费分类
                  </div>
                </div>
              </div>
              <AppIcon name="chevron_right" class="text-light-on-surface-variant" />
            </RouterLink>
          </li>

          <li>
            <RouterLink
              to="/me/backup"
              class="px-lg py-md min-h-[60px] flex items-center justify-between gap-md hover:bg-pink-50 active:bg-pink-200 transition-colors duration-state-change"
            >
              <div class="flex items-center gap-md min-w-0">
                <div class="w-10 h-10 rounded-md bg-pink-100 flex items-center justify-center shrink-0">
                  <AppIcon name="cloud_download" class="text-[24px] text-pink-600" />
                </div>
                <div class="min-w-0">
                  <div class="font-title text-title-md text-light-on-surface">数据备份与恢复</div>
                  <div class="font-body text-body-md text-light-on-surface-variant truncate">
                    {{ backupSubtitle }}
                  </div>
                </div>
              </div>
              <AppIcon name="chevron_right" class="text-light-on-surface-variant" />
            </RouterLink>
          </li>

          <li>
            <RouterLink
              to="/me/about"
              class="px-lg py-md min-h-[60px] flex items-center justify-between gap-md hover:bg-pink-50 active:bg-pink-200 transition-colors duration-state-change"
            >
              <div class="flex items-center gap-md min-w-0">
                <div class="w-10 h-10 rounded-md bg-pink-100 flex items-center justify-center shrink-0">
                  <AppIcon name="help_outline" class="text-[24px] text-pink-600" />
                </div>
                <div class="min-w-0">
                  <div class="font-title text-title-md text-light-on-surface">关于与帮助</div>
                  <div class="font-body text-body-md text-light-on-surface-variant">
                    使用说明与数据安全提示
                  </div>
                </div>
              </div>
              <AppIcon name="chevron_right" class="text-light-on-surface-variant" />
            </RouterLink>
          </li>
        </ul>
      </nav>
    </section>

    <section aria-label="本机数据状态">
      <div class="bg-pink-100 rounded-lg px-lg py-md flex items-center gap-md">
        <AppIcon name="verified_user" class="text-[24px] text-pink-700 shrink-0" />
        <p class="font-body text-body-md text-light-on-surface">
          数据仅保存在本机浏览器，不上传服务器。建议定期导出备份文件。
        </p>
      </div>
    </section>

    <section aria-label="登录状态">
      <div class="bg-light-surface-card rounded-lg px-lg py-md flex items-center justify-between gap-md card-shadow">
        <div class="min-w-0">
          <p class="font-label text-label-sm text-light-on-surface-variant">当前账号</p>
          <p class="font-title text-title-md text-light-on-surface truncate">{{ account }}</p>
        </div>
        <button
          type="button"
          class="h-10 px-md rounded-full bg-pink-100 text-light-on-surface font-label text-label-md hover:bg-pink-200 shrink-0 press-scale"
          @click="logout"
        >
          退出登录
        </button>
      </div>
    </section>

    <footer class="pt-sm text-center">
      <p class="font-label text-label-sm text-light-on-surface-variant">个人消费记账 V1.0</p>
    </footer>
  </main>
</template>
