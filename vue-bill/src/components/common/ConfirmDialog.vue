<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useUiStore } from '@/stores/ui'
import { useModal } from '@/composables/useModal'

const ui = useUiStore()
const { confirmState } = storeToRefs(ui)
const panelRef = ref<HTMLElement | null>(null)
const cancelRef = ref<HTMLButtonElement | null>(null)

const open = computed(() => confirmState.value !== null)

function cancel(): void {
  ui.resolveConfirm(false)
}

function accept(): void {
  ui.resolveConfirm(true)
}

useModal(() => open.value, panelRef, {
  onEscape: cancel,
  initialFocus: () => cancelRef.value,
})
</script>

<template>
  <Teleport to="body">
    <Transition name="dialog">
      <div
        v-if="confirmState"
        class="fixed inset-0 z-[60] bg-light-on-surface/45 flex items-center justify-center px-xl"
        @click.self="cancel"
      >
        <div
          ref="panelRef"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          :aria-describedby="confirmState.description ? 'confirm-desc' : undefined"
          tabindex="-1"
          class="dialog-card w-full max-w-[340px] bg-light-surface-card rounded-lg p-xl flex flex-col gap-lg outline-none"
          style="box-shadow: 0 8px 24px rgba(247, 85, 136, 0.18)"
        >
          <div class="flex items-start gap-md">
            <span
              class="material-symbols-outlined text-danger text-[24px] shrink-0 mt-xs"
              aria-hidden="true"
              >warning</span
            >
            <div class="flex flex-col gap-xs min-w-0">
              <h3 id="confirm-title" class="font-headline text-headline-md text-light-on-surface break-words">
                {{ confirmState.title }}
              </h3>
              <p
                v-if="confirmState.description"
                id="confirm-desc"
                class="font-body text-body-md text-light-on-surface-variant break-words"
              >
                {{ confirmState.description }}
              </p>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-md">
            <button
              ref="cancelRef"
              type="button"
              class="h-11 rounded-full bg-pink-100 text-light-on-surface font-label text-label-md hover:bg-pink-200 active:scale-[0.97] transition-transform duration-state-change"
              @click="cancel"
            >
              {{ confirmState.cancelText }}
            </button>
            <button
              type="button"
              class="h-11 rounded-full font-label text-label-md active:scale-[0.97] transition-transform duration-state-change"
              :class="
                confirmState.danger
                  ? 'bg-danger text-on-danger'
                  : 'bg-light-primary text-light-on-primary hover:bg-light-primary-hover'
              "
              @click="accept"
            >
              {{ confirmState.okText }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
