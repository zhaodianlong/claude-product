<script setup lang="ts">
import { computed } from 'vue'

export interface DonutItem {
  label: string
  value: number
  color?: string
}

const props = withDefaults(
  defineProps<{
    items: DonutItem[]
    size?: number
    thickness?: number
    centerLabel?: string
    centerValue?: string
  }>(),
  { size: 168, thickness: 15, centerLabel: '', centerValue: '' },
)

const FALLBACK_COLORS = [
  '#D3316A',
  '#FC7B9D',
  '#F59E0B',
  '#2E9B70',
  '#2563A8',
  '#8B5CF6',
  '#8A9099',
]

const RADIUS = 42
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const total = computed(() =>
  props.items.reduce((sum, item) => sum + Math.max(0, item.value), 0),
)

const segments = computed(() => {
  if (total.value <= 0) return []
  let consumed = 0
  return props.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.value > 0)
    .map(({ item, index }) => {
      const fraction = item.value / total.value
      const segment = {
        key: `${item.label}-${index}`,
        color: item.color || FALLBACK_COLORS[index % FALLBACK_COLORS.length]!,
        dasharray: `${Math.max(fraction * CIRCUMFERENCE - 0.8, 0.5)} ${CIRCUMFERENCE}`,
        dashoffset: -consumed * CIRCUMFERENCE,
      }
      consumed += fraction
      return segment
    })
})
</script>

<template>
  <div class="relative shrink-0" :style="{ width: `${size}px`, height: `${size}px` }">
    <svg viewBox="0 0 120 120" class="h-full w-full -rotate-90" role="img" aria-label="分类占比环形图">
      <circle
        cx="60"
        cy="60"
        :r="RADIUS"
        fill="none"
        stroke="#F3EDF0"
        :stroke-width="thickness"
      />
      <circle
        v-for="segment in segments"
        :key="segment.key"
        cx="60"
        cy="60"
        :r="RADIUS"
        fill="none"
        :stroke="segment.color"
        :stroke-width="thickness"
        :stroke-dasharray="segment.dasharray"
        :stroke-dashoffset="segment.dashoffset"
        class="transition-all duration-500"
      />
    </svg>
    <div class="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
      <slot name="center">
        <span v-if="centerLabel" class="text-[11px] text-ink-faint">{{ centerLabel }}</span>
        <span v-if="centerValue" class="mt-0.5 text-base font-semibold tabular-nums text-ink">
          {{ centerValue }}
        </span>
      </slot>
    </div>
  </div>
</template>
