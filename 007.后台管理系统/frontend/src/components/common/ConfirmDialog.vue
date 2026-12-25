<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { AlertTriangle, HelpCircle } from 'lucide-vue-next'
import { useUiStore } from '@/stores/ui'
import { trapFocus, useModalStack } from '@/composables/useModal'

const ui = useUiStore()
const { confirmState } = storeToRefs(ui)
const cancelButton = ref<HTMLButtonElement | null>(null)

const isOpen = computed(() => confirmState.value !== null)

useModalStack(() => isOpen.value, () => ui.resolveConfirm(false))

watch(confirmState, async (state) => {
  if (!state) return
  await nextTick()
  cancelButton.value?.focus()
})

function onKeydown(event: KeyboardEvent): void {
  const panel = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>(
    '[role="alertdialog"]',
  )
  if (panel) trapFocus(panel, event)
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="confirmState"
        :key="confirmState.id"
        class="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-[#2B1B24]/45 p-4 backdrop-blur-[2px]"
        @keydown="onKeydown"
      >
        <div
          role="alertdialog"
          aria-modal="true"
          :aria-label="confirmState.title"
          class="modal-panel max-w-[400px] p-5"
        >
          <div class="flex items-start gap-3.5">
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              :class="
                confirmState.danger
                  ? 'bg-danger-soft text-danger'
                  : 'bg-brand-50 text-brand-600'
              "
            >
              <AlertTriangle v-if="confirmState.danger" class="h-5 w-5" />
              <HelpCircle v-else class="h-5 w-5" />
            </span>
            <div class="min-w-0 flex-1 pt-0.5">
              <h2 class="text-base font-semibold text-ink">{{ confirmState.title }}</h2>
              <p
                v-if="confirmState.description"
                class="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-soft"
              >
                {{ confirmState.description }}
              </p>
            </div>
          </div>
          <div class="mt-5 flex justify-end gap-2">
            <button
              ref="cancelButton"
              type="button"
              class="btn-secondary"
              data-testid="confirm-cancel"
              @click="ui.resolveConfirm(false)"
            >
              {{ confirmState.cancelText }}
            </button>
            <button
              type="button"
              :class="confirmState.danger ? 'btn-danger' : 'btn-primary'"
              data-testid="confirm-ok"
              @click="ui.resolveConfirm(true)"
            >
              {{ confirmState.okText }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
