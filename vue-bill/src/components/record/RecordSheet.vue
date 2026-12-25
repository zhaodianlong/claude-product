<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import BottomSheet from '@/components/common/BottomSheet.vue'
import AppIcon from '@/components/common/AppIcon.vue'
import CategoryAvatar from '@/components/common/CategoryAvatar.vue'
import { MAX_NOTE_LENGTH, MIN_DATE, OTHER_ID } from '@/constants/ledger'
import { formatMonth, formatShortDate, isValidDate, shiftDate, todayStr } from '@/lib/date'
import { formatAmountInput, formatMoney, parseYuan, sanitizeAmount } from '@/lib/money'
import { ApiError } from '@/lib/api'
import { codePoints, truncateCodePoints } from '@/lib/util'
import { useRemoteLedgerStore } from '@/stores/ledgerRemote'
import { useUiStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import type { ApiRecord, RecordPayload } from '@/types/api'

const ui = useUiStore()
const remote = useRemoteLedgerStore()
const view = useViewStore()
const route = useRoute()
const { recordSheetOpen, recordSheetId } = storeToRefs(ui)
const { categories, settings } = storeToRefs(remote)

const today = todayStr()

const amountRaw = ref('')
const categoryId = ref(OTHER_ID)
const date = ref(today)
const note = ref('')
const initialSnapshot = ref('')
const saving = ref(false)
const loading = ref(false)
const loadError = ref('')
const formReady = ref(false)
const editingRecord = ref<ApiRecord | null>(null)
const amountInputRef = ref<HTMLInputElement | null>(null)
const dateInputRef = ref<HTMLInputElement | null>(null)

let prepareSeq = 0

const isEdit = computed(() => editingRecord.value !== null)
const title = computed(() => (recordSheetId.value ? '编辑账单' : '记一笔'))

const amountCents = computed(() => parseYuan(amountRaw.value))
const showAmountError = computed(() => amountRaw.value.trim() !== '' && amountCents.value === null)
const noteRemaining = computed(() => MAX_NOTE_LENGTH - codePoints(note.value))
const canSave = computed(
  () => formReady.value && amountCents.value !== null && !saving.value && !loading.value,
)

const quickDates = computed(() => [
  { label: '今天', date: today },
  { label: '昨天', date: shiftDate(today, -1) },
  { label: '前天', date: shiftDate(today, -2) },
])
const isOtherDate = computed(() => !quickDates.value.some((item) => item.date === date.value))

function makeSnapshot(): string {
  return JSON.stringify([amountRaw.value, categoryId.value, date.value, note.value])
}

const dirty = computed(() => {
  if (!formReady.value) return false
  if (isEdit.value) return makeSnapshot() !== initialSnapshot.value
  return amountRaw.value.trim() !== ''
})

function defaultCategoryId(): string {
  const last = settings.value?.lastCategoryId
  if (last && categories.value.some((category) => category.id === last)) return last
  return (
    categories.value.find((category) => category.id === OTHER_ID)?.id ??
    categories.value[0]?.id ??
    OTHER_ID
  )
}

function fillForm(record: ApiRecord | null): void {
  if (record) {
    amountRaw.value = formatAmountInput(record.amount)
    categoryId.value = record.categoryId
    date.value = record.date
    note.value = record.note || ''
  } else {
    amountRaw.value = ''
    categoryId.value = defaultCategoryId()
    date.value = today
    note.value = ''
  }
  initialSnapshot.value = makeSnapshot()
}

async function prepareForm(): Promise<void> {
  const seq = ++prepareSeq
  const editingId = recordSheetId.value
  loading.value = true
  loadError.value = ''
  formReady.value = false
  editingRecord.value = null
  saving.value = false

  try {
    let record: ApiRecord | null = null
    if (editingId) {
      ;[record] = await Promise.all([
        remote.fetchRecordById(editingId),
        categories.value.length > 0 ? Promise.resolve() : remote.ensureReferenceData(),
      ])
    } else {
      await remote.ensureReferenceData()
    }
    if (seq !== prepareSeq || !recordSheetOpen.value) return

    editingRecord.value = record
    fillForm(record)
    loading.value = false
    formReady.value = true
    await nextTick()
    if (seq === prepareSeq && recordSheetOpen.value) amountInputRef.value?.focus()
  } catch (error) {
    if (seq !== prepareSeq || !recordSheetOpen.value) return
    loading.value = false
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return
    loadError.value =
      error instanceof Error && error.message ? error.message : '加载失败，请稍后重试'
  }
}

watch(
  [recordSheetOpen, recordSheetId],
  ([open]) => {
    if (open) void prepareForm()
    else prepareSeq += 1
  },
  { flush: 'sync' },
)

function onAmountInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const clean = sanitizeAmount(input.value)
  amountRaw.value = clean
  if (input.value !== clean) input.value = clean
}

function onNoteInput(event: Event): void {
  const input = event.target as HTMLInputElement
  const clean = truncateCodePoints(input.value, MAX_NOTE_LENGTH)
  note.value = clean
  if (input.value !== clean) input.value = clean
}

function selectDate(value: string): void {
  if (!isValidDate(value) || value < MIN_DATE || value > today) return
  date.value = value
}

function onDatePick(event: Event): void {
  const input = event.target as HTMLInputElement
  const value = input.value
  if (isValidDate(value) && value >= MIN_DATE && value <= today) {
    date.value = value
  } else {
    input.value = date.value
  }
}

function openDatePicker(): void {
  const input = dateInputRef.value
  if (!input) return
  if (typeof input.showPicker === 'function') {
    try {
      input.showPicker()
      return
    } catch {
      /* 某些浏览器在非用户手势下会抛错，退回到 click */
    }
  }
  input.click()
}

async function save(): Promise<void> {
  if (saving.value || loading.value || !formReady.value) return
  const cents = amountCents.value
  if (cents === null) return
  saving.value = true

  const input: RecordPayload = {
    amount: cents,
    categoryId: categoryId.value,
    date: date.value,
    note: note.value.trim(),
  }
  const existing = editingRecord.value

  try {
    const record = existing
      ? await remote.updateRecord(existing.id, input)
      : await remote.createRecord(input)

    const recordMonth = input.date.slice(0, 7)
    const viewedMonth = route.name === 'stats' ? view.statsMonth : view.billsMonth
    ui.closeRecord()

    if (!existing) {
      if (recordMonth === viewedMonth) {
        ui.showToast(`已记一笔 ¥${formatMoney(cents)}`)
        if (route.name === 'bills') remote.flashRecord(record.id)
      } else {
        ui.showToast(`已记一笔 ¥${formatMoney(cents)}（${formatMonth(recordMonth)}）`)
      }
    } else if (recordMonth === viewedMonth) {
      ui.showToast('已保存')
    } else {
      ui.showToast(`已保存，该账单已移至 ${formatMonth(recordMonth)}`)
    }
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return
    ui.showToast(
      error instanceof Error && error.message ? error.message : '保存失败，请重试',
      'danger',
    )
  } finally {
    saving.value = false
  }
}

async function requestClose(): Promise<void> {
  if (saving.value) return
  if (loading.value || !formReady.value) {
    ui.closeRecord()
    return
  }
  if (dirty.value) {
    const ok = await ui.confirm({
      title: isEdit.value ? '放弃修改？' : '放弃这笔记录？',
      description: '当前已输入的内容将不会保存。',
      okText: '放弃',
      cancelText: '继续编辑',
      danger: true,
    })
    if (!ok) return
  }
  ui.closeRecord()
}

async function removeRecord(): Promise<void> {
  const record = editingRecord.value
  if (!record) return
  const ok = await ui.confirm({
    title: `删除这笔 ¥${formatMoney(record.amount)} 的账单？`,
    description: '删除后该记录将从账单和统计中移除。',
    okText: '确认删除',
    danger: true,
  })
  if (!ok) return

  try {
    await remote.deleteRecord(record.id)
    ui.closeRecord()
    ui.showToast('已删除', 'danger')
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return
    ui.showToast(
      error instanceof Error && error.message ? error.message : '删除失败，请重试',
      'danger',
    )
  }
}
</script>

<template>
  <BottomSheet
    :open="recordSheetOpen"
    labelled-by="entry-modal-title"
    initial-focus="#entry-amount"
    @request-close="requestClose"
  >
    <div class="flex items-center justify-between">
      <button
        type="button"
        aria-label="关闭"
        class="w-11 h-11 rounded-full inline-flex items-center justify-center text-light-on-surface hover:bg-pink-100 active:bg-pink-200 transition-colors duration-state-change"
        @click="requestClose"
      >
        <AppIcon name="close" class="text-[24px]" />
      </button>

      <h2 id="entry-modal-title" class="font-headline text-headline-md text-light-on-surface">
        {{ title }}
      </h2>

      <div class="w-11 h-11" aria-hidden="true"></div>
    </div>

    <template v-if="loading">
      <div class="py-2xl flex flex-col items-center justify-center gap-sm" role="status">
        <p class="font-body text-body-md text-light-on-surface-variant">正在加载…</p>
      </div>
    </template>

    <template v-else-if="loadError">
      <div role="alert" class="bg-danger-container rounded-md p-md flex items-start gap-sm">
        <AppIcon name="error" class="text-[20px] text-danger shrink-0" />
        <p class="font-body text-body-md text-on-danger-container break-words">{{ loadError }}</p>
      </div>
      <button
        type="button"
        class="w-full h-11 rounded-full bg-pink-100 text-light-on-surface font-label text-label-md hover:bg-pink-200 active:scale-[0.97] transition-transform duration-state-change"
        @click="prepareForm"
      >
        重试
      </button>
    </template>

    <template v-else-if="formReady">
      <div class="flex flex-col gap-xs">
        <label for="entry-amount" class="sr-only">消费金额</label>
        <div
          class="bg-pink-50 rounded-md px-lg py-md border flex items-center justify-between gap-sm transition-colors duration-state-change"
          :class="showAmountError ? 'border-danger' : 'border-divider focus-within:border-pink-500'"
        >
          <span class="font-label text-label-md text-light-on-surface-variant shrink-0">金额</span>
          <div class="flex items-baseline justify-end gap-xs flex-1 min-w-0">
            <span class="font-headline text-headline-md text-light-on-surface">¥</span>
            <input
              id="entry-amount"
              ref="amountInputRef"
              :value="amountRaw"
              type="text"
              inputmode="decimal"
              placeholder="0.00"
              autocomplete="off"
              aria-describedby="amount-error"
              :aria-invalid="showAmountError"
              class="w-full min-w-0 text-right bg-transparent border-0 p-0 focus:ring-0 focus:outline-none font-display text-display-lg-mobile text-light-on-surface tabular-nums placeholder:text-light-outline"
              @input="onAmountInput"
            />
          </div>
        </div>
        <p
          v-if="showAmountError"
          id="amount-error"
          class="font-body text-body-md text-danger px-xs flex items-center gap-xs"
          role="alert"
        >
          <AppIcon name="error" class="text-[16px]" />
          <span>请输入大于 0 的有效金额</span>
        </p>
      </div>

      <div class="flex flex-col gap-sm">
        <span class="font-label text-label-md text-light-on-surface-variant px-xs">分类</span>
        <div
          class="grid grid-cols-5 gap-sm max-h-52 overflow-y-auto py-xs"
          role="group"
          aria-label="选择分类"
        >
          <button
            v-for="category in categories"
            :key="category.id"
            type="button"
            :aria-pressed="category.id === categoryId"
            class="flex flex-col items-center justify-center gap-xs py-sm px-xs rounded-md transition-colors duration-state-change"
            :class="
              category.id === categoryId
                ? 'bg-pink-100 ring-2 ring-pink-500'
                : 'hover:bg-pink-50'
            "
            @click="categoryId = category.id"
          >
            <CategoryAvatar :category="category" />
            <span class="font-label text-label-sm text-light-on-surface truncate w-full text-center">
              {{ category.name }}
            </span>
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-sm">
        <div class="flex items-center justify-between px-xs">
          <span class="font-label text-label-md text-light-on-surface-variant">日期</span>
          <span class="font-body text-body-md text-light-on-surface">{{ formatShortDate(date, today) }}</span>
        </div>
        <div class="flex flex-wrap items-center gap-sm">
          <button
            v-for="item in quickDates"
            :key="item.label"
            type="button"
            :aria-pressed="date === item.date"
            class="h-10 px-md rounded-full font-label text-label-md transition-colors duration-state-change"
            :class="
              date === item.date
                ? 'bg-pink-100 text-pink-700'
                : 'bg-pink-50 text-light-on-surface-variant hover:bg-pink-100'
            "
            @click="selectDate(item.date)"
          >
            {{ item.label }}
          </button>

          <button
            type="button"
            :aria-pressed="isOtherDate"
            class="h-10 px-md rounded-full font-label text-label-md inline-flex items-center gap-xs transition-colors duration-state-change"
            :class="
              isOtherDate
                ? 'bg-pink-100 text-pink-700'
                : 'bg-pink-50 text-light-on-surface-variant hover:bg-pink-100'
            "
            @click="openDatePicker"
          >
            <AppIcon name="calendar_today" class="text-[18px]" />
            <span>其他日期</span>
          </button>
          <input
            ref="dateInputRef"
            :value="date"
            type="date"
            :min="MIN_DATE"
            :max="today"
            class="sr-only"
            tabindex="-1"
            aria-hidden="true"
            @change="onDatePick"
          />
        </div>
      </div>

      <div class="flex flex-col gap-xs">
        <div
          class="bg-light-surface-card rounded-md px-lg py-sm border border-divider focus-within:border-pink-500 flex items-center gap-md transition-colors duration-state-change"
        >
          <label for="entry-note" class="font-label text-label-md text-light-on-surface-variant shrink-0">备注</label>
          <input
            id="entry-note"
            :value="note"
            type="text"
            placeholder="写点什么（选填）"
            autocomplete="off"
            class="w-full min-w-0 bg-transparent border-0 p-0 focus:ring-0 focus:outline-none font-title text-title-md text-light-on-surface placeholder:text-light-outline"
            @input="onNoteInput"
          />
          <span
            v-if="noteRemaining <= 20"
            class="font-label text-label-sm text-light-on-surface-variant shrink-0 tabular-nums"
          >
            {{ noteRemaining }}
          </span>
        </div>
      </div>

      <div class="flex items-center gap-md">
        <button
          v-if="isEdit"
          type="button"
          class="h-12 px-xl rounded-full bg-danger text-on-danger font-label text-label-lg shrink-0 active:scale-[0.97] transition-transform duration-state-change"
          @click="removeRecord"
        >
          删除
        </button>

        <button
          type="button"
          :disabled="!canSave"
          class="flex-1 h-12 rounded-full bg-light-primary text-light-on-primary inline-flex items-center justify-center hover:bg-light-primary-hover active:bg-light-primary-hover active:scale-[0.97] disabled:bg-pink-200 disabled:text-light-on-surface-variant disabled:cursor-not-allowed disabled:active:scale-100 transition-transform duration-state-change ease-state-change"
          @click="save"
        >
          <span class="font-label text-label-lg">{{ saving ? '保存中…' : '保 存' }}</span>
        </button>
      </div>
    </template>
  </BottomSheet>
</template>
