<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import { trapFocus, useModalStack } from '@/composables/useModal'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    subtitle?: string
    size?: 'sm' | 'md' | 'lg' | 'xl'
    variant?: 'center' | 'drawer'
    closeOnBackdrop?: boolean
  }>(),
  { size: 'md', variant: 'center', closeOnBackdrop: true },
)

const emit = defineEmits<{ close: [] }>()

const panelRef = ref<HTMLElement | null>(null)

useModalStack(
  () => props.open,
  () => emit('close'),
)

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    await nextTick()
    const panel = panelRef.value
    if (!panel) return
    const target = panel.querySelector<HTMLElement>('[data-autofocus]')
    ;(target ?? panel).focus()
  },
)

const sizeClass = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-xl',
  xl: 'max-w-3xl',
} as const

function onBackdrop(): void {
  if (props.closeOnBackdrop) emit('close')
}

function onKeydown(event: KeyboardEvent): void {
  if (panelRef.value) trapFocus(panelRef.value, event)
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="open"
        class="fixed inset-0 z-50 flex"
        :class="
          variant === 'drawer'
            ? 'justify-end'
            : 'items-center justify-center overflow-y-auto p-4'
        "
      >
        <div
          class="absolute inset-0 bg-[#2B1B24]/40 backdrop-blur-[2px]"
          aria-hidden="true"
          @click="onBackdrop"
        ></div>
        <div
          ref="panelRef"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          class="relative z-10 flex flex-col bg-surface shadow-pop outline-none"
          :class="
            variant === 'drawer'
              ? 'h-full w-full max-w-lg'
              : ['max-h-[calc(100vh-2rem)] w-full rounded-2xl border border-line', sizeClass[size]]
          "
          @keydown="onKeydown"
        >
          <header
            class="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4"
          >
            <div class="min-w-0">
              <h2 class="truncate text-base font-semibold text-ink">{{ title }}</h2>
              <p v-if="subtitle" class="mt-0.5 truncate text-xs text-ink-faint">
                {{ subtitle }}
              </p>
            </div>
            <button
              type="button"
              class="-mr-1.5 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-canvas hover:text-ink"
              aria-label="关闭"
              @click="emit('close')"
            >
              <X class="h-[18px] w-[18px]" />
            </button>
          </header>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <slot />
          </div>
          <footer
            v-if="$slots.footer"
            class="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-canvas/40 px-5 py-3.5"
          >
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
