<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { useUiStore } from '@/stores/ui'
import AppIcon from './AppIcon.vue'

const ui = useUiStore()
const { toast } = storeToRefs(ui)
</script>

<template>
  <div
    class="fixed top-lg inset-x-0 z-[70] flex justify-center pointer-events-none px-lg"
    aria-live="polite"
    aria-atomic="true"
  >
    <Transition name="toast">
      <div
        v-if="toast"
        :key="toast.id"
        class="bg-light-on-surface text-light-surface-card rounded-full px-xl py-sm flex items-center gap-sm pointer-events-auto max-w-full"
        style="box-shadow: 0 8px 24px rgba(247, 85, 136, 0.18)"
        role="status"
      >
        <AppIcon
          :name="toast.tone === 'danger' ? 'delete' : 'check_circle'"
          class="text-[18px]"
          :class="toast.tone === 'danger' ? 'text-danger-container' : 'text-pink-300'"
        />
        <span class="font-label text-label-md">{{ toast.text }}</span>
      </div>
    </Transition>
  </div>
</template>
