<script setup lang="ts">
import { computed } from 'vue'
import type { Category } from '@/types/ledger'
import { OTHER_TINT, tintOf } from '@/constants/ledger'

const props = withDefaults(
  defineProps<{
    category?: Category | null
    size?: 'sm' | 'md' | 'lg'
  }>(),
  { category: null, size: 'md' },
)

const sizeClass = {
  sm: 'w-9 h-9 text-lg',
  md: 'w-10 h-10 text-xl',
  lg: 'w-14 h-14 text-2xl',
} as const

const background = computed(() => (props.category ? tintOf(props.category.color) : OTHER_TINT))
</script>

<template>
  <div
    class="rounded-md flex items-center justify-center shrink-0"
    :class="sizeClass[size]"
    :style="{ backgroundColor: background }"
    aria-hidden="true"
  >
    {{ category?.icon || '📦' }}
  </div>
</template>
