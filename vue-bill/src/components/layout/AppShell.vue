<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useLedgerStore } from '@/stores/ledger'
import AppIcon from '@/components/common/AppIcon.vue'
import BottomNav from './BottomNav.vue'
import FabButton from './FabButton.vue'
import RecordSheet from '@/components/record/RecordSheet.vue'

const ledger = useLedgerStore()
const { corrupt, corruptDismissed, storageAvailable } = storeToRefs(ledger)
</script>

<template>
  <div class="min-h-screen max-w-[480px] mx-auto bg-light-surface flex flex-col relative pb-page-safe">
    <div
      v-if="!storageAvailable"
      role="status"
      class="bg-warning-container px-lg py-sm flex items-start gap-sm text-label-md text-on-warning-container"
    >
      <AppIcon name="warning" class="text-[18px] text-warning shrink-0" />
      <p class="flex-1">浏览器本地存储不可用，本次记录只保存在内存中，关闭页面后会丢失。</p>
    </div>

    <div
      v-if="corrupt && !corruptDismissed"
      role="alert"
      class="bg-danger-container px-lg py-sm flex items-start gap-sm text-label-md text-on-danger-container"
    >
      <AppIcon name="error" class="text-[18px] text-danger shrink-0" />
      <p class="flex-1">
        本机数据损坏，已使用空数据启动，原始数据已另存。
        <RouterLink to="/me/backup" class="text-pink-700 underline underline-offset-2">去恢复</RouterLink>
      </p>
      <button
        type="button"
        aria-label="关闭数据损坏提示"
        class="w-6 h-6 -my-1 -mr-1 inline-flex items-center justify-center rounded-full hover:bg-danger/10 shrink-0"
        @click="ledger.dismissCorrupt()"
      >
        <AppIcon name="close" class="text-[16px]" />
      </button>
    </div>

    <RouterView />

    <FabButton />
    <BottomNav />
    <RecordSheet />
  </div>
</template>
