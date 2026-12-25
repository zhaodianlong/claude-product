import { SCHEMA_VERSION } from '@/constants/ledger'
import type { BackupCheckResult, BackupFile, LedgerData } from '@/types/ledger'
import { validateData } from './ledgerRules'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 生成备份文件内容（不修改传入的数据） */
export function buildBackup(data: LedgerData, now: Date = new Date()): BackupFile {
  const copy = JSON.parse(JSON.stringify(data)) as LedgerData
  return {
    app: 'ledger',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    categories: copy.categories,
    records: copy.records,
    settings: copy.settings,
  }
}

/**
 * 校验备份对象。app 标识、数据结构、字段规则任一不通过都整体拒绝。
 */
export function checkBackup(obj: unknown): BackupCheckResult {
  if (!isPlainObject(obj) || obj.app !== 'ledger') {
    return { ok: false, errors: ['这不是有效的备份文件'], totalErrors: 1 }
  }
  const result = validateData(obj)
  if (!result.ok) {
    return { ok: false, errors: result.errors, totalErrors: result.totalErrors }
  }
  const data = result.data
  const total = data.records.reduce((sum, r) => sum + r.amount, 0)
  return {
    ok: true,
    errors: [],
    data,
    info: {
      exportedAt:
        typeof obj.exportedAt === 'string' && !Number.isNaN(Date.parse(obj.exportedAt))
          ? obj.exportedAt
          : null,
      records: data.records.length,
      categories: data.categories.length,
      total,
    },
  }
}
