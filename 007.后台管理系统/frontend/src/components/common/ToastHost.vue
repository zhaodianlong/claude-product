<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { CheckCircle2, XCircle } from 'lucide-vue-next'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const { toast } = storeToRefs(ui)
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-0 bottom-6 z-[90] flex justify-center px-4"
    aria-live="polite"
    aria-atomic="true"
  >
    <Transition name="toast">
      <div
        v-if="toast"
        :key="toast.id"
        class="pointer-events-auto inline-flex max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium text-white shadow-pop"
        :class="toast.tone === 'danger' ? 'bg-danger' : 'bg-ink'"
        role="status"
      >
        <XCircle v-if="toast.tone === 'danger'" class="h-4 w-4 shrink-0" />
        <CheckCircle2 v-else class="h-4 w-4 shrink-0 text-emerald-300" />
        <span class="truncate">{{ toast.text }}</span>
      </div>
    </Transition>
  </div>
</template>
