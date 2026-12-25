<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/common/AppIcon.vue'
import CategoryAvatar from '@/components/common/CategoryAvatar.vue'
import CategorySheet from '@/components/categories/CategorySheet.vue'
import { MAX_CATEGORIES, OTHER_ID } from '@/constants/ledger'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'
import type { Category } from '@/types/ledger'

const ledger = useLedgerStore()
const ui = useUiStore()

const sheetOpen = ref(false)
const editingId = ref<string | null>(null)

const sortable = computed(() => ledger.categories.filter((c) => c.id !== OTHER_ID))
const otherCategory = computed(() => ledger.categoryById(OTHER_ID) ?? null)
const ordered = computed<Category[]>(() =>
  otherCategory.value ? [...sortable.value, otherCategory.value] : sortable.value,
)
const canAdd = computed(() => ledger.categories.length < MAX_CATEGORIES)

function openAdd(): void {
  if (!canAdd.value) return
  editingId.value = null
  sheetOpen.value = true
}

function openEdit(category: Category): void {
  if (category.id === OTHER_ID) return
  editingId.value = category.id
  sheetOpen.value = true
}

function closeSheet(): void {
  sheetOpen.value = false
}

function move(category: Category, direction: -1 | 1): void {
  const result = ledger.moveCategory(category.id, direction)
  if (!result.ok && result.error !== '已经到头了') {
    ui.showToast(result.error, 'danger')
  }
}

async function remove(category: Category): Promise<void> {
  const count = ledger.countRecordsOf(category.id)
  const ok = await ui.confirm({
    title: `删除「${category.name}」？`,
    description:
      count > 0
        ? `该分类下有 ${count} 笔账单，删除后这些账单将归入「其他」。`
        : '删除后不可恢复。',
    okText: '确认删除',
    danger: true,
  })
  if (!ok) return
  const result = ledger.deleteCategory(category.id)
  if (!result.ok) {
    ui.showToast(result.error || '删除失败，请重试', 'danger')
    return
  }
  ui.showToast('已删除分类，账单已归入「其他」')
}
</script>

<template>
  <header class="sticky top-0 z-20 bg-light-surface px-lg pt-md pb-sm flex items-center justify-between min-h-[60px]">
    <div class="flex items-center gap-xs">
      <RouterLink
        to="/me"
        aria-label="返回我的"
        class="w-11 h-11 rounded-full inline-flex items-center justify-center text-light-on-surface hover:bg-pink-100 active:bg-pink-200 transition-colors duration-state-change"
      >
        <AppIcon name="arrow_back" class="text-[24px]" />
      </RouterLink>
      <h1 class="font-headline text-headline-lg text-light-on-surface">分类管理</h1>
    </div>

    <button
      type="button"
      :disabled="!canAdd"
      class="h-10 px-lg rounded-full bg-light-primary text-light-on-primary font-label text-label-md inline-flex items-center gap-xs hover:bg-light-primary-hover active:scale-[0.97] disabled:bg-pink-200 disabled:text-light-on-surface-variant disabled:active:scale-100 disabled:cursor-not-allowed transition-transform duration-state-change"
      @click="openAdd"
    >
      <AppIcon name="add" class="text-[18px]" />
      <span>新增</span>
    </button>
  </header>

  <main class="flex-1 px-lg flex flex-col gap-md">
    <div class="flex items-center justify-between gap-sm px-xs">
      <p class="font-body text-body-md text-light-on-surface-variant tabular-nums">
        已使用 {{ ledger.categories.length }} / {{ MAX_CATEGORIES }} 个分类
      </p>
      <span class="font-label text-label-sm text-light-on-surface-variant">
        {{ canAdd ? '点击可编辑' : `已达 ${MAX_CATEGORIES} 个上限` }}
      </span>
    </div>

    <ul class="bg-light-surface-card rounded-lg divide-y divide-divider overflow-hidden card-shadow">
      <li
        v-for="(category, index) in ordered"
        :key="category.id"
        class="px-lg py-sm min-h-[60px] flex items-center justify-between gap-sm"
      >
        <component
          :is="category.id === OTHER_ID ? 'div' : 'button'"
          :type="category.id === OTHER_ID ? undefined : 'button'"
          class="flex items-center gap-md flex-1 min-w-0 text-left py-xs px-xs rounded-md transition-colors duration-state-change"
          :class="category.id === OTHER_ID ? '' : 'hover:bg-pink-50'"
          @click="openEdit(category)"
        >
          <CategoryAvatar :category="category" />
          <span class="min-w-0 block">
            <span class="font-title text-title-md text-light-on-surface truncate block">
              {{ category.name }}
            </span>
            <span
              v-if="category.id === OTHER_ID"
              class="font-label text-label-sm text-light-on-surface-variant block"
            >
              系统兜底 · 不可修改或删除
            </span>
          </span>
        </component>

        <div v-if="category.id !== OTHER_ID" class="flex items-center shrink-0">
          <button
            type="button"
            :aria-label="`上移 ${category.name}`"
            :disabled="index === 0"
            class="w-10 h-10 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-pink-100 disabled:opacity-25 disabled:hover:bg-transparent"
            @click="move(category, -1)"
          >
            <AppIcon name="arrow_upward" class="text-[20px]" />
          </button>
          <button
            type="button"
            :aria-label="`下移 ${category.name}`"
            :disabled="index === sortable.length - 1"
            class="w-10 h-10 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-pink-100 disabled:opacity-25 disabled:hover:bg-transparent"
            @click="move(category, 1)"
          >
            <AppIcon name="arrow_downward" class="text-[20px]" />
          </button>
          <button
            type="button"
            :aria-label="`删除 ${category.name}`"
            class="w-10 h-10 rounded-full inline-flex items-center justify-center text-light-on-surface-variant hover:bg-danger-container hover:text-danger transition-colors duration-state-change"
            @click="remove(category)"
          >
            <AppIcon name="delete" class="text-[20px]" />
          </button>
        </div>
      </li>
    </ul>
  </main>

  <CategorySheet :open="sheetOpen" :category-id="editingId" @close="closeSheet" />
</template>
