<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import BottomSheet from '@/components/common/BottomSheet.vue'
import AppIcon from '@/components/common/AppIcon.vue'
import { EMOJIS, OTHER_ID, PALETTE, paletteNameOf } from '@/constants/ledger'
import { truncateCodePoints } from '@/lib/util'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'
import type { CategoryInput } from '@/types/ledger'

const props = defineProps<{
  open: boolean
  categoryId: string | null
}>()
const emit = defineEmits<{ close: [] }>()

const ledger = useLedgerStore()
const ui = useUiStore()

const name = ref('')
const icon = ref('☕')
const color = ref(PALETTE[0]!.color)
const errorText = ref('')
const initialSnapshot = ref('')
const saving = ref(false)

const editingCategory = computed(() => {
  if (!props.categoryId || props.categoryId === OTHER_ID) return null
  return ledger.categoryById(props.categoryId) ?? null
})
const isEdit = computed(() => editingCategory.value !== null)

function makeSnapshot(): string {
  return JSON.stringify([name.value, icon.value, color.value])
}
const dirty = computed(() => makeSnapshot() !== initialSnapshot.value)

function initForm(): void {
  const category = editingCategory.value
  if (category) {
    name.value = category.name
    icon.value = category.icon
    color.value = category.color
  } else {
    name.value = ''
    icon.value = '☕'
    color.value = PALETTE[0]!.color
  }
  errorText.value = ''
  saving.value = false
  initialSnapshot.value = makeSnapshot()
}

watch(
  [() => props.open, () => props.categoryId],
  ([open]) => {
    if (open) initForm()
  },
  { flush: 'sync' },
)

function onNameInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const clean = truncateCodePoints(input.value, 6)
  name.value = clean
  if (input.value !== clean) input.value = clean
  if (errorText.value) errorText.value = ''
}

function chooseColor(value: string): void {
  color.value = value
}

function chooseIcon(value: string): void {
  icon.value = value
}

async function requestClose(): Promise<void> {
  if (saving.value) return
  if (dirty.value) {
    const ok = await ui.confirm({
      title: '放弃修改？',
      description: '当前填写的内容将不会保存。',
      okText: '放弃',
      cancelText: '继续编辑',
      danger: true,
    })
    if (!ok) return
  }
  emit('close')
}

function save(): void {
  if (saving.value) return
  saving.value = true
  const input: CategoryInput = {
    name: name.value.trim(),
    icon: icon.value,
    color: color.value,
  }
  const existing = editingCategory.value
  const result = existing
    ? ledger.updateCategory(existing.id, input)
    : ledger.addCategory(input)
  if (!result.ok) {
    saving.value = false
    errorText.value = result.error
    return
  }
  emit('close')
  ui.showToast(existing ? '已更新分类' : '已新增分类')
}
</script>

<template>
  <BottomSheet
    :open="open"
    labelled-by="cat-modal-title"
    initial-focus="#category-name"
    @request-close="requestClose"
  >
    <div class="flex items-center justify-between">
      <button
        type="button"
        aria-label="关闭"
        class="w-11 h-11 rounded-full inline-flex items-center justify-center text-light-on-surface hover:bg-pink-100"
        @click="requestClose"
      >
        <AppIcon name="close" class="text-[24px]" />
      </button>
      <h2 id="cat-modal-title" class="font-headline text-headline-md text-light-on-surface">
        {{ isEdit ? '编辑分类' : '新增分类' }}
      </h2>
      <div class="w-11 h-11" aria-hidden="true"></div>
    </div>

    <div class="flex flex-col gap-xs">
      <label for="category-name" class="font-label text-label-md text-light-on-surface-variant px-xs">
        分类名称（1 到 6 个字）
      </label>
      <input
        id="category-name"
        :value="name"
        type="text"
        placeholder="例如：奶茶、健身"
        autocomplete="off"
        :aria-invalid="Boolean(errorText)"
        aria-describedby="cat-name-error"
        class="w-full rounded-md px-lg py-md border border-divider focus:border-pink-500 focus:outline-none font-title text-title-md text-light-on-surface placeholder:text-light-outline transition-colors duration-state-change"
        @input="onNameInput"
      />
      <p
        v-if="errorText"
        id="cat-name-error"
        class="font-body text-body-md text-danger px-xs flex items-center gap-xs"
        role="alert"
      >
        <AppIcon name="error" class="text-[16px]" />
        <span>{{ errorText }}</span>
      </p>
    </div>

    <div class="flex flex-col gap-sm">
      <span class="font-label text-label-md text-light-on-surface-variant px-xs">图标底色</span>
      <div class="grid grid-cols-8 gap-sm px-xs" role="group" aria-label="选择图标底色">
        <button
          v-for="item in PALETTE"
          :key="item.color"
          type="button"
          :aria-label="item.name"
          :title="item.name"
          :aria-pressed="color === item.color"
          class="w-full max-w-[32px] aspect-square rounded-full mx-auto flex items-center justify-center transition-transform duration-state-change"
          :class="color === item.color ? 'ring-2 ring-offset-2 ring-pink-500 scale-110' : ''"
          :style="{ backgroundColor: item.color }"
          @click="chooseColor(item.color)"
        >
          <AppIcon v-if="color === item.color" name="check" class="text-[16px] text-white" />
        </button>
      </div>
      <span class="sr-only" aria-live="polite">已选择{{ paletteNameOf(color) }}</span>
    </div>

    <div class="flex flex-col gap-sm">
      <span class="font-label text-label-md text-light-on-surface-variant px-xs">选择图标</span>
      <div
        class="grid grid-cols-8 gap-xs max-h-44 overflow-y-auto p-xs bg-pink-50 rounded-md"
        role="group"
        aria-label="选择分类图标"
      >
        <button
          v-for="emoji in EMOJIS"
          :key="emoji"
          type="button"
          :aria-label="`图标 ${emoji}`"
          :aria-pressed="icon === emoji"
          class="h-10 rounded-md flex items-center justify-center text-xl leading-none transition-colors duration-state-change"
          :class="icon === emoji ? 'bg-pink-100 ring-2 ring-pink-500' : 'hover:bg-pink-100'"
          @click="chooseIcon(emoji)"
        >
          {{ emoji }}
        </button>
      </div>
    </div>

    <button
      type="button"
      :disabled="saving"
      class="w-full h-12 rounded-full bg-light-primary text-light-on-primary inline-flex items-center justify-center hover:bg-light-primary-hover active:scale-[0.97] disabled:opacity-60 transition-transform duration-state-change"
      @click="save"
    >
      <span class="font-label text-label-lg">保 存</span>
    </button>
  </BottomSheet>
</template>
