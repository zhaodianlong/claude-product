<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { formatNumber } from '@/lib/format'

const props = withDefaults(
  defineProps<{
    page: number
    totalPages: number
    total?: number
    pageSize?: number
  }>(),
  { pageSize: 20 },
)

const emit = defineEmits<{ 'update:page': [page: number] }>()

type PageItem = number | 'ellipsis-left' | 'ellipsis-right'

const pageItems = computed<PageItem[]>(() => {
  const total = Math.max(1, props.totalPages)
  const current = Math.min(Math.max(1, props.page), total)
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1)
  if (current <= 4) return [1, 2, 3, 4, 5, 'ellipsis-right', total]
  if (current >= total - 3) {
    return [1, 'ellipsis-left', total - 4, total - 3, total - 2, total - 1, total]
  }
  return [1, 'ellipsis-left', current - 1, current, current + 1, 'ellipsis-right', total]
})

function go(target: number): void {
  const total = Math.max(1, props.totalPages)
  const next = Math.min(Math.max(1, target), total)
  if (next !== props.page) emit('update:page', next)
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-3">
    <p class="text-xs text-ink-faint">
      <template v-if="total !== undefined">
        共 {{ formatNumber(total) }} 条 · 第 {{ page }} / {{ Math.max(1, totalPages) }} 页
      </template>
      <template v-else>第 {{ page }} / {{ Math.max(1, totalPages) }} 页</template>
    </p>
    <nav v-if="totalPages > 1" class="flex items-center gap-1" aria-label="分页">
      <button
        type="button"
        class="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink-soft transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="page <= 1"
        aria-label="上一页"
        data-testid="pagination-prev"
        @click="go(page - 1)"
      >
        <ChevronLeft class="h-4 w-4" />
      </button>
      <template v-for="item in pageItems" :key="item">
        <span
          v-if="typeof item === 'string'"
          class="flex h-8 w-7 items-center justify-center text-xs text-ink-faint"
          aria-hidden="true"
        >
          …
        </span>
        <button
          v-else
          type="button"
          class="h-8 min-w-8 rounded-lg px-2 text-xs font-medium transition-colors"
          :class="
            item === page
              ? 'bg-brand-600 text-white'
              : 'text-ink-soft hover:bg-canvas'
          "
          :aria-current="item === page ? 'page' : undefined"
          :aria-label="`第 ${item} 页`"
          @click="go(item)"
        >
          {{ item }}
        </button>
      </template>
      <button
        type="button"
        class="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-ink-soft transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="page >= totalPages"
        aria-label="下一页"
        data-testid="pagination-next"
        @click="go(page + 1)"
      >
        <ChevronRight class="h-4 w-4" />
      </button>
    </nav>
  </div>
</template>
