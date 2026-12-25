<script setup lang="ts">
import { computed } from 'vue'
import { formatCompactYuan, formatNumber } from '@/lib/format'

export interface BarPoint {
  label: string
  value: number
  secondary?: string
  axisLabel?: string
}

const props = withDefaults(
  defineProps<{
    points: BarPoint[]
    valueType?: 'money' | 'count'
    color?: 'brand' | 'green'
    plotHeight?: number
    unit?: string
  }>(),
  { valueType: 'count', color: 'brand', plotHeight: 200, unit: '' },
)

const TICK_COUNT = 4

function niceCeil(max: number): number {
  if (!(max > 0)) return TICK_COUNT
  const rough = max / TICK_COUNT
  const power = 10 ** Math.floor(Math.log10(rough))
  const normalized = rough / power
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * power
  return step * TICK_COUNT
}

const maxValue = computed(() => niceCeil(Math.max(0, ...props.points.map((p) => p.value))))

const ticks = computed(() =>
  Array.from({ length: TICK_COUNT + 1 }, (_, index) => (maxValue.value * index) / TICK_COUNT),
)

const bars = computed(() =>
  props.points.map((point, index) => {
    const ratio = maxValue.value > 0 ? Math.max(0, point.value) / maxValue.value : 0
    const percent = point.value > 0 ? Math.max(ratio * 100, 2) : 0
    return {
      ...point,
      index,
      percent,
      tooltipBottom: Math.min(percent, 80) + 2,
    }
  }),
)

const showAllLabels = computed(() => props.points.length <= 10)

const visibleLabelIndexes = computed(() => {
  const count = props.points.length
  if (showAllLabels.value) return new Set(props.points.map((_, index) => index))
  const indexes = new Set<number>()
  const slots = 5
  for (let i = 0; i <= slots; i += 1) {
    indexes.add(Math.round((i * (count - 1)) / slots))
  }
  return indexes
})

function formatTick(value: number): string {
  return props.valueType === 'money' ? formatCompactYuan(value) : formatNumber(value)
}

function displayValue(value: number): string {
  if (props.valueType === 'money') {
    const yuan = String(Math.floor(Math.abs(value) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    const fen = String(Math.abs(value) % 100).padStart(2, '0')
    return `¥${value < 0 ? '-' : ''}${yuan}.${fen}`
  }
  return `${formatNumber(value)}${props.unit}`
}

function pointLabel(point: BarPoint): string {
  const base = `${point.label}：${displayValue(point.value)}`
  return point.secondary ? `${base}，${point.secondary}` : base
}
</script>

<template>
  <div class="w-full" role="img" :aria-label="`柱状图，共 ${points.length} 个数据点`">
    <div class="flex gap-2">
      <div class="relative w-12 shrink-0" :style="{ height: `${plotHeight}px` }">
        <span
          v-for="(tick, index) in ticks"
          :key="index"
          class="absolute right-0 translate-y-1/2 whitespace-nowrap text-[10px] tabular-nums text-ink-faint"
          :style="{ bottom: `${(index / TICK_COUNT) * 100}%` }"
        >
          {{ formatTick(tick) }}
        </span>
      </div>
      <div class="min-w-0 flex-1">
        <div class="relative" :style="{ height: `${plotHeight}px` }">
          <div
            v-for="tickIndex in ticks.length"
            :key="tickIndex"
            class="absolute inset-x-0 border-t"
            :class="tickIndex === 1 ? 'border-line' : 'border-dashed border-line-soft'"
            :style="{ bottom: `${((tickIndex - 1) / TICK_COUNT) * 100}%` }"
            aria-hidden="true"
          ></div>
          <div class="absolute inset-0 flex items-end gap-[2px] sm:gap-1">
            <div
              v-for="bar in bars"
              :key="bar.index"
              class="group relative flex h-full min-w-0 flex-1 items-end justify-center outline-none"
              :tabindex="bar.value > 0 ? 0 : -1"
              :aria-label="pointLabel(bar)"
            >
              <div
                v-if="bar.value > 0"
                class="w-full max-w-[30px] rounded-t-[4px] transition-all duration-200 group-hover:brightness-110 group-focus-visible:ring-2 group-focus-visible:ring-brand-300"
                :class="
                  color === 'green'
                    ? 'bg-gradient-to-t from-[#2E9B70] to-[#7AD3AE]'
                    : 'bg-gradient-to-t from-brand-600 to-brand-300'
                "
                :style="{ height: `${bar.percent}%` }"
              ></div>
              <div
                v-if="bar.value > 0"
                class="pointer-events-none absolute left-1/2 z-20 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[11px] leading-4 text-white shadow-pop group-hover:block group-focus-visible:block"
                :style="{ bottom: `${bar.tooltipBottom}%` }"
              >
                <div class="font-medium">{{ bar.label }}：{{ displayValue(bar.value) }}</div>
                <div v-if="bar.secondary" class="text-white/70">{{ bar.secondary }}</div>
              </div>
            </div>
          </div>
        </div>
        <div class="mt-2 flex gap-[2px] sm:gap-1" aria-hidden="true">
          <div
            v-for="(point, index) in points"
            :key="index"
            class="min-w-0 flex-1 text-center text-[10px] leading-4 text-ink-faint"
          >
            <span v-if="visibleLabelIndexes.has(index)" class="whitespace-nowrap">
              {{ point.axisLabel ?? point.label }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
