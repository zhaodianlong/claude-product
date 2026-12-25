<script setup lang="ts">
import { computed } from 'vue'
import { MIN_MONTH } from '@/constants/ledger'
import { currentMonth, formatMonth, shiftMonth } from '@/lib/date'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ month: string }>()
const emit = defineEmits<{ 'update:month': [month: string] }>()

const thisMonth = currentMonth()
const isCurrent = computed(() => props.month === thisMonth)
const isMin = computed(() => props.month <= MIN_MONTH)
const atOrAfterCurrent = computed(() => props.month >= thisMonth)

function go(delta: number): void {
  if (delta < 0 && isMin.value) return
  if (delta > 0 && atOrAfterCurrent.value) return
  emit('update:month', shiftMonth(props.month, delta))
}

function backToCurrent(): void {
  emit('update:month', thisMonth)
}
</script>

<template>
  <header class="sticky top-0 z-20 bg-light-surface px-lg pt-md pb-sm flex items-center justify-between gap-xs">
    <div class="flex items-center gap-xs min-w-0">
      <button
        type="button"
        aria-label="上个月"
        :disabled="isMin"
        class="w-11 h-11 rounded-full inline-flex items-center justify-center shrink-0 text-light-on-surface hover:bg-pink-100 active:bg-pink-200 disabled:opacity-35 disabled:hover:bg-transparent transition-colors duration-state-change ease-state-change"
        @click="go(-1)"
      >
        <AppIcon name="chevron_left" class="text-[24px]" />
      </button>

      <h1 class="font-headline text-headline-lg text-light-on-surface px-xs tabular-nums whitespace-nowrap">
        {{ formatMonth(month) }}
      </h1>

      <button
        type="button"
        aria-label="下个月"
        :disabled="atOrAfterCurrent"
        class="w-11 h-11 rounded-full inline-flex items-center justify-center shrink-0 text-light-on-surface hover:bg-pink-100 active:bg-pink-200 disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors duration-state-change ease-state-change"
        @click="go(1)"
      >
        <AppIcon name="chevron_right" class="text-[24px]" />
      </button>
    </div>

    <button
      v-if="!isCurrent"
      type="button"
      class="h-9 px-md rounded-full bg-pink-100 text-pink-700 font-label text-label-sm hover:bg-pink-200 active:scale-[0.97] transition-transform duration-state-change shrink-0"
      @click="backToCurrent"
    >
      回到本月
    </button>
  </header>
</template>
