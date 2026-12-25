<script setup lang="ts">
import { ref, watch } from 'vue'
import { CalendarDays } from 'lucide-vue-next'
import type { DateRange } from '@/types/api'
import {
  isValidDateString,
  rangeForPreset,
  type RangePreset,
} from '@/lib/date'

const range = defineModel<DateRange>('range', { required: true })
const preset = defineModel<RangePreset>('preset', { default: '30d' })

const from = ref(range.value.from)
const to = ref(range.value.to)
const error = ref('')

const presets: { key: Exclude<RangePreset, 'custom'>; label: string }[] = [
  { key: '7d', label: '近 7 天' },
  { key: '30d', label: '近 30 天' },
  { key: 'month', label: '本月' },
  { key: 'lastMonth', label: '上月' },
]

watch(
  range,
  (next) => {
    from.value = next.from
    to.value = next.to
    error.value = ''
  },
  { deep: true },
)

function selectPreset(key: Exclude<RangePreset, 'custom'>): void {
  error.value = ''
  preset.value = key
  range.value = rangeForPreset(key)
}

function applyDates(): void {
  if (!isValidDateString(from.value) || !isValidDateString(to.value)) {
    error.value = '请选择有效的开始与结束日期'
    return
  }
  if (from.value > to.value) {
    error.value = '开始日期不能晚于结束日期'
    return
  }
  error.value = ''
  preset.value = 'custom'
  const next = { from: from.value, to: to.value }
  if (next.from !== range.value.from || next.to !== range.value.to) {
    range.value = next
  }
}

function resetPreset(): void {
  selectPreset('30d')
}

defineExpose({ resetPreset })
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex flex-wrap items-center gap-2.5">
      <div
        class="inline-flex rounded-xl border border-line bg-surface p-1"
        role="group"
        aria-label="时间范围快捷项"
      >
        <button
          v-for="item in presets"
          :key="item.key"
          type="button"
          class="h-8 rounded-lg px-3 text-xs font-medium transition-colors"
          :class="
            preset === item.key
              ? 'bg-brand-600 text-white shadow-sm'
              : 'text-ink-soft hover:bg-canvas'
          "
          :aria-pressed="preset === item.key"
          :data-testid="`range-preset-${item.key}`"
          @click="selectPreset(item.key)"
        >
          {{ item.label }}
        </button>
      </div>
      <div class="flex items-center gap-1.5">
        <CalendarDays class="hidden h-4 w-4 text-ink-faint sm:block" />
        <input
          v-model="from"
          type="date"
          class="field-input !h-9 !w-[142px] !text-xs"
          aria-label="开始日期"
          :max="to || undefined"
          data-testid="range-from"
          @change="applyDates"
        />
        <span class="text-xs text-ink-faint">至</span>
        <input
          v-model="to"
          type="date"
          class="field-input !h-9 !w-[142px] !text-xs"
          aria-label="结束日期"
          :min="from || undefined"
          data-testid="range-to"
          @change="applyDates"
        />
      </div>
    </div>
    <p v-if="error" class="text-xs text-danger" role="alert">{{ error }}</p>
  </div>
</template>
