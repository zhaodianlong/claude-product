<script setup lang="ts">
import { AlertTriangle, Inbox, LoaderCircle, RefreshCw } from 'lucide-vue-next'

withDefaults(
  defineProps<{
    state: 'loading' | 'empty' | 'error'
    title?: string
    description?: string
    compact?: boolean
  }>(),
  { compact: false },
)

defineEmits<{ retry: [] }>()
</script>

<template>
  <div
    class="flex flex-col items-center justify-center px-6 text-center"
    :class="compact ? 'py-8' : 'py-16'"
    :role="state === 'error' ? 'alert' : 'status'"
  >
    <template v-if="state === 'loading'">
      <LoaderCircle class="h-7 w-7 animate-spin text-brand-400" />
      <p class="mt-3 text-sm text-ink-faint">{{ title ?? '正在加载…' }}</p>
    </template>
    <template v-else-if="state === 'error'">
      <span class="flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
        <AlertTriangle class="h-5 w-5" />
      </span>
      <p class="mt-3 text-sm font-medium text-ink">{{ title ?? '加载失败' }}</p>
      <p v-if="description" class="mt-1 max-w-sm text-xs leading-relaxed text-ink-faint">
        {{ description }}
      </p>
      <button type="button" class="btn-secondary btn-sm mt-4" @click="$emit('retry')">
        <RefreshCw class="h-3.5 w-3.5" />
        重试
      </button>
    </template>
    <template v-else>
      <span class="flex h-12 w-12 items-center justify-center rounded-full bg-canvas text-ink-faint">
        <Inbox class="h-5 w-5" />
      </span>
      <p class="mt-3 text-sm font-medium text-ink">{{ title ?? '暂无数据' }}</p>
      <p v-if="description" class="mt-1 max-w-sm text-xs leading-relaxed text-ink-faint">
        {{ description }}
      </p>
      <slot />
    </template>
  </div>
</template>
