<script setup lang="ts">
import { ref } from 'vue'
import { useModal } from '@/composables/useModal'

const props = withDefaults(
  defineProps<{
    open: boolean
    labelledBy?: string
    ariaLabel?: string
    initialFocus?: string
  }>(),
  { labelledBy: undefined, ariaLabel: undefined, initialFocus: undefined },
)

const emit = defineEmits<{ requestClose: [] }>()
const panelRef = ref<HTMLElement | null>(null)

function requestClose(): void {
  emit('requestClose')
}

useModal(
  () => props.open,
  panelRef,
  {
    onEscape: requestClose,
    initialFocus: () => {
      if (!props.initialFocus || !panelRef.value) return null
      return panelRef.value.querySelector<HTMLElement>(props.initialFocus)
    },
  },
)
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div v-if="open" class="fixed inset-0 z-40 flex items-end justify-center">
        <div
          class="sheet-backdrop absolute inset-0 bg-light-on-surface/40"
          aria-hidden="true"
          @click="requestClose"
        ></div>
        <div
          ref="panelRef"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="labelledBy"
          :aria-label="ariaLabel"
          tabindex="-1"
          class="sheet-panel relative w-full max-w-[480px] bg-light-surface-card rounded-t-xl px-lg pt-lg pb-[calc(24px+env(safe-area-inset-bottom))] flex flex-col gap-lg max-h-[92vh] overflow-y-auto outline-none"
          style="box-shadow: 0 -8px 32px rgba(247, 85, 136, 0.16)"
        >
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
