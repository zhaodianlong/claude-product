<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import AppIcon from '@/components/common/AppIcon.vue'
import { BACKUP_MAX_BYTES, MAX_RECORDS, WARN_RECORDS } from '@/constants/ledger'
import { checkBackup, buildBackup } from '@/lib/backup'
import { formatDateTime, toDateStr } from '@/lib/date'
import { downloadText, isWeChatBrowser } from '@/lib/files'
import { formatMoney } from '@/lib/money'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'
import type { BackupInfo, LedgerData } from '@/types/ledger'

interface PendingRestore {
  data: LedgerData
  info: BackupInfo
}

const ledger = useLedgerStore()
const ui = useUiStore()
const { recordCount, lastBackupAt } = storeToRefs(ledger)

const wechat = isWeChatBrowser()
const fileInputRef = ref<HTMLInputElement | null>(null)
const errors = ref<string[]>([])
const totalErrors = ref(0)
const pending = ref<PendingRestore | null>(null)
const restoring = ref(false)

const lastBackupText = computed(() => formatDateTime(lastBackupAt.value))

function setErrors(list: string[], total: number): void {
  errors.value = list
  totalErrors.value = total
}

function clearFeedback(): void {
  errors.value = []
  totalErrors.value = 0
}

function exportBackup(): void {
  if (wechat) {
    ui.showToast('请在系统浏览器中打开后再备份')
    return
  }
  const now = new Date()
  const backup = buildBackup(ledger.data, now)
  try {
    downloadText(`账单备份_${toDateStr(now)}.json`, JSON.stringify(backup, null, 2))
  } catch {
    ui.showToast('导出失败，请重试', 'danger')
    return
  }
  const result = ledger.markBackedUp(backup.exportedAt)
  if (result.ok) {
    ui.showToast('备份已导出')
  } else {
    ui.showToast('备份已导出，但备份时间保存失败', 'danger')
  }
}

function pickFile(): void {
  fileInputRef.value?.click()
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return

  clearFeedback()
  pending.value = null

  if (file.size > BACKUP_MAX_BYTES) {
    setErrors(['文件过大'], 1)
    return
  }

  let text: string
  try {
    text = await file.text()
  } catch {
    setErrors(['这不是有效的备份文件'], 1)
    return
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    setErrors(['这不是有效的备份文件'], 1)
    return
  }

  const result = checkBackup(parsed)
  if (!result.ok) {
    setErrors(result.errors, result.totalErrors)
    return
  }
  pending.value = { data: result.data, info: result.info }
}

function cancelRestore(): void {
  pending.value = null
  clearFeedback()
}

async function restore(): Promise<void> {
  const item = pending.value
  if (!item || restoring.value) return
  const ok = await ui.confirm({
    title: '恢复并覆盖当前数据？',
    description: `当前的全部账单和分类会被备份文件替换（恢复后共 ${item.info.records} 笔账单），无法撤销。`,
    okText: '恢复并覆盖',
    danger: true,
  })
  if (!ok) return

  restoring.value = true
  const result = ledger.restoreValidated(item.data)
  restoring.value = false
  if (!result.ok) {
    setErrors([result.error], 1)
    return
  }
  pending.value = null
  clearFeedback()
  ui.showToast(`已恢复 ${item.info.records} 笔账单`)
}
</script>

<template>
  <header class="sticky top-0 z-20 bg-light-surface px-lg pt-md pb-sm flex items-center gap-xs min-h-[60px]">
    <RouterLink
      to="/me"
      aria-label="返回我的"
      class="w-11 h-11 rounded-full inline-flex items-center justify-center shrink-0 text-light-on-surface hover:bg-pink-100 active:bg-pink-200 transition-colors duration-state-change"
    >
      <AppIcon name="arrow_back" class="text-[24px]" />
    </RouterLink>
    <h1 class="font-headline text-headline-lg text-light-on-surface whitespace-nowrap">数据备份与恢复</h1>
  </header>

  <main class="flex-1 px-lg flex flex-col gap-xl">
    <div v-if="wechat" class="bg-info-container rounded-lg px-lg py-md flex items-start gap-sm" role="status">
      <AppIcon name="info" class="text-[20px] text-info shrink-0" />
      <p class="font-body text-body-md text-on-info-container">
        微信内置浏览器无法下载文件，请复制链接到系统浏览器中打开后再备份。
      </p>
    </div>

    <div
      v-if="recordCount >= WARN_RECORDS"
      class="bg-warning-container rounded-lg px-lg py-md flex items-start gap-sm"
      role="status"
    >
      <AppIcon name="warning" class="text-[20px] text-warning shrink-0" />
      <p class="font-body text-body-md text-on-warning-container">
        已有 {{ recordCount.toLocaleString('en-US') }} 笔账单，建议尽快导出备份。浏览器最多保存
        {{ MAX_RECORDS.toLocaleString('en-US') }} 笔。
      </p>
    </div>

    <section aria-label="本机数据概况">
      <article class="bg-pink-100 rounded-lg p-xl flex flex-col gap-md">
        <h2 class="font-headline text-headline-md text-light-on-surface">本机数据</h2>
        <dl class="flex flex-col gap-sm">
          <div class="flex items-baseline justify-between gap-md">
            <dt class="font-body text-body-md text-light-on-surface-variant">当前账单</dt>
            <dd class="font-title text-title-md text-light-on-surface tabular-nums">
              {{ recordCount }} 笔
            </dd>
          </div>
          <div class="flex items-baseline justify-between gap-md">
            <dt class="font-body text-body-md text-light-on-surface-variant">分类数量</dt>
            <dd class="font-title text-title-md text-light-on-surface tabular-nums">
              {{ ledger.categories.length }} 个
            </dd>
          </div>
          <div class="flex items-baseline justify-between gap-md pt-sm border-t border-baseline">
            <dt class="font-body text-body-md text-light-on-surface-variant shrink-0">上次备份</dt>
            <dd class="font-title text-title-md text-light-on-surface tabular-nums text-right">
              {{ lastBackupText }}
            </dd>
          </div>
        </dl>
      </article>
    </section>

    <section aria-label="备份">
      <article class="bg-light-surface-card rounded-lg p-xl flex flex-col gap-md card-shadow">
        <h2 class="font-headline text-headline-md text-light-on-surface">备份</h2>
        <p class="font-body text-body-md text-light-on-surface-variant">
          把全部账单和分类导出成一个 JSON 文件。清理浏览器数据、换手机之前，请先备份。
        </p>
        <button
          type="button"
          class="w-full h-12 rounded-full bg-light-primary text-light-on-primary inline-flex items-center justify-center gap-sm font-label text-label-lg hover:bg-light-primary-hover active:scale-[0.97] transition-transform duration-state-change"
          @click="exportBackup"
        >
          <AppIcon name="download" class="text-[20px]" />
          <span>导出备份</span>
        </button>
      </article>
    </section>

    <section aria-label="恢复">
      <article class="bg-light-surface-card rounded-lg p-xl flex flex-col gap-md card-shadow">
        <h2 class="font-headline text-headline-md text-light-on-surface">恢复</h2>
        <p class="font-body text-body-md text-light-on-surface-variant">
          选择备份文件。校验通过后，备份里的数据会覆盖当前全部数据。
        </p>

        <div
          v-if="errors.length > 0"
          class="bg-danger-container rounded-md p-md flex items-start gap-sm"
          role="alert"
        >
          <AppIcon name="error" class="text-[20px] text-danger shrink-0" />
          <div class="flex flex-col gap-xs min-w-0">
            <p class="font-label text-label-md text-on-danger-container">无法恢复这个文件</p>
            <ul class="list-disc pl-lg font-body text-body-md text-on-danger-container break-words">
              <li v-for="(message, index) in errors" :key="index">{{ message }}</li>
            </ul>
            <p v-if="totalErrors > errors.length" class="font-label text-label-sm text-on-danger-container">
              另有 {{ totalErrors - errors.length }} 项问题
            </p>
            <p class="font-body text-body-md text-on-danger-container">当前数据没有改动。</p>
          </div>
        </div>

        <div v-if="pending" class="bg-pink-50 rounded-md p-md flex flex-col gap-md">
          <div class="flex items-center gap-sm">
            <AppIcon name="check_circle" class="text-[20px] text-success shrink-0" />
            <h3 class="font-title text-title-md text-light-on-surface">备份校验通过</h3>
          </div>
          <dl class="flex flex-col gap-sm">
            <div class="flex items-baseline justify-between gap-md">
              <dt class="font-body text-body-md text-light-on-surface-variant">备份时间</dt>
              <dd class="font-label text-label-md text-light-on-surface tabular-nums text-right">
                {{ pending.info.exportedAt ? formatDateTime(pending.info.exportedAt) : '未知' }}
              </dd>
            </div>
            <div class="flex items-baseline justify-between gap-md">
              <dt class="font-body text-body-md text-light-on-surface-variant">账单笔数</dt>
              <dd class="font-label text-label-md text-light-on-surface tabular-nums">
                {{ pending.info.records }} 笔
              </dd>
            </div>
            <div class="flex items-baseline justify-between gap-md">
              <dt class="font-body text-body-md text-light-on-surface-variant">分类数量</dt>
              <dd class="font-label text-label-md text-light-on-surface tabular-nums">
                {{ pending.info.categories }} 个
              </dd>
            </div>
            <div class="flex items-baseline justify-between gap-md">
              <dt class="font-body text-body-md text-light-on-surface-variant">账单合计</dt>
              <dd class="font-label text-label-md text-light-on-surface tabular-nums">
                ¥ {{ formatMoney(pending.info.total) }}
              </dd>
            </div>
          </dl>
          <p class="font-body text-body-md text-light-on-surface-variant">
            恢复会覆盖当前全部数据，且无法撤销。
          </p>
          <div class="flex flex-col gap-sm">
            <button
              type="button"
              :disabled="restoring"
              class="w-full h-12 rounded-full bg-danger text-on-danger inline-flex items-center justify-center font-label text-label-lg active:scale-[0.97] disabled:opacity-60 transition-transform duration-state-change"
              @click="restore"
            >
              恢复并覆盖当前数据
            </button>
            <button
              type="button"
              class="w-full h-11 rounded-full bg-pink-100 text-light-on-surface font-label text-label-md hover:bg-pink-200 active:scale-[0.97] transition-transform duration-state-change"
              @click="cancelRestore"
            >
              取消
            </button>
          </div>
        </div>

        <button
          v-else
          type="button"
          class="w-full h-12 rounded-full bg-pink-100 text-light-on-surface inline-flex items-center justify-center gap-sm font-label text-label-md hover:bg-pink-200 active:scale-[0.97] transition-transform duration-state-change"
          @click="pickFile"
        >
          <AppIcon name="upload" class="text-[20px]" />
          <span>选择备份文件</span>
        </button>
        <input
          ref="fileInputRef"
          type="file"
          accept=".json,application/json"
          class="sr-only"
          tabindex="-1"
          aria-hidden="true"
          @change="onFileChange"
        />
      </article>
    </section>

    <p class="font-body text-body-md text-light-on-surface-variant px-xs">
      备份文件包含全部账单、分类和设置，请妥善保管。恢复前可以先导出当前数据作为额外备份。
    </p>
  </main>
</template>
