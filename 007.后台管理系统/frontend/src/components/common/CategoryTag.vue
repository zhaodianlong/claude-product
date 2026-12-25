<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    name?: string | null
    icon?: string | null
    color?: string | null
    size?: 'sm' | 'md'
  }>(),
  { name: '未分类', icon: null, color: null, size: 'md' },
)

const background = computed(() => {
  const hex = props.color && /^#[0-9a-fA-F]{6}$/.test(props.color) ? props.color : '#8A9099'
  return `${hex}1F`
})
</script>

<template>
  <span class="inline-flex min-w-0 items-center gap-2">
    <span
      class="flex shrink-0 items-center justify-center rounded-lg"
      :class="size === 'sm' ? 'h-6 w-6 text-xs' : 'h-8 w-8 text-[15px]'"
      :style="{ backgroundColor: background }"
      aria-hidden="true"
    >
      {{ icon || '🏷️' }}
    </span>
    <span class="truncate font-medium text-ink">{{ name || '未分类' }}</span>
  </span>
</template>
