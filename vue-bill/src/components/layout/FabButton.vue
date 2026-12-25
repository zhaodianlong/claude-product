<script setup lang="ts">
import { useUiStore } from '@/stores/ui'
import AppIcon from '@/components/common/AppIcon.vue'

const ui = useUiStore()
</script>

<template>
  <div
    class="fixed fab-position inset-x-0 z-30 max-w-[480px] mx-auto pointer-events-none flex justify-end px-lg"
  >
    <button
      type="button"
      aria-label="记一笔"
      class="pointer-events-auto w-14 h-14 rounded-full bg-pink-500 text-light-on-fab inline-flex items-center justify-center fab-shadow hover:bg-pink-600 active:scale-[0.95] transition-transform duration-state-change ease-state-change"
      @click="ui.openRecord()"
    >
      <AppIcon name="add" class="text-[28px]" />
    </button>
  </div>
</template>
