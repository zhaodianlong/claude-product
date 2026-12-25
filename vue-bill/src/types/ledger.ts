export type PaymentMethod = 'wechat' | 'alipay' | 'cash' | 'card' | 'other'

export interface Category {
  id: string
  name: string
  icon: string
  color: string
  order: number
  preset: boolean
}

export interface LedgerRecord {
  id: string
  /** 金额，单位为分 */
  amount: number
  categoryId: string
  /** 本地日期 YYYY-MM-DD */
  date: string
  /** 记录时间 HH:mm，编辑时保持不变 */
  time: string | null
  note: string
  payment?: PaymentMethod | null
  createdAt: string
  updatedAt: string
}

export interface Settings {
  lastCategoryId: string
  lastPayment: PaymentMethod | null
  lastBackupAt: string | null
}

export interface LedgerData {
  schemaVersion: 1
  records: LedgerRecord[]
  categories: Category[]
  settings: Settings
}

export interface BackupFile extends LedgerData {
  app: 'ledger'
  exportedAt: string
}

export interface BackupInfo {
  exportedAt: string | null
  records: number
  categories: number
  total: number
}

export type ValidationResult =
  | { ok: true; errors: []; data: LedgerData }
  | { ok: false; errors: string[]; totalErrors: number }

export type BackupCheckResult =
  | { ok: true; errors: []; data: LedgerData; info: BackupInfo }
  | { ok: false; errors: string[]; totalErrors: number }

export type SaveError = 'quota' | 'unknown'

export type MutationResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { value?: undefined } : { value: T }))
  | { ok: false; error: string; saveError?: SaveError }

export interface RecordInput {
  amount: number
  categoryId: string
  date: string
  note: string
}

export interface CategoryInput {
  name: string
  icon: string
  color: string
}
