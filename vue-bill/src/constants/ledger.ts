import type { Category, LedgerData, PaymentMethod } from '@/types/ledger'

export const STORAGE_KEY = 'ledger.v1.data'
export const CORRUPT_PREFIX = 'ledger.v1.corrupt.'
export const SESSION_KEY = 'ledger.v1.session'
export const SCHEMA_VERSION = 1

export const MAX_RECORDS = 10000
export const WARN_RECORDS = 8000
export const MAX_CATEGORIES = 30
export const MAX_AMOUNT = 99999999
export const MIN_DATE = '2000-01-01'
export const MIN_MONTH = '2000-01'
export const MAX_NOTE_LENGTH = 100
export const NAME_MAX_LENGTH = 6
export const BACKUP_MAX_BYTES = 10 * 1024 * 1024

export const OTHER_ID = 'c_other'
export const OTHER_COLOR = '#8A9099'
export const OTHER_TINT = '#EEF0F2'

export interface PaletteColor {
  name: string
  color: string
  tint: string
}

/** 分类色板顺序与 002 保持一致，不要调整 */
export const PALETTE: PaletteColor[] = [
  { name: '草莓红', color: '#DB4241', tint: '#FEE4E1' },
  { name: '天空蓝', color: '#288DD4', tint: '#DBEEFE' },
  { name: '薄荷绿', color: '#269E5F', tint: '#D5F5DE' },
  { name: '鸢尾紫', color: '#7D5EE0', tint: '#EAE8FE' },
  { name: '蜜桃橙', color: '#DC701C', tint: '#FEE6D7' },
  { name: '湖水青', color: '#1397A3', tint: '#D1F3F6' },
  { name: '蜂蜜黄', color: '#B38F12', tint: '#F7EBCA' },
  { name: '玫紫', color: '#CA4BB5', tint: '#FEE1F7' },
]

const PALETTE_COLORS = PALETTE.map((p) => p.color)

export function isCategoryColor(color: unknown): color is string {
  return typeof color === 'string' && PALETTE_COLORS.includes(color)
}

export function tintOf(color: string): string {
  if (color === OTHER_COLOR) return OTHER_TINT
  return PALETTE.find((p) => p.color === color)?.tint ?? '#F3F0F1'
}

export function paletteNameOf(color: string): string {
  return PALETTE.find((p) => p.color === color)?.name ?? '中性灰'
}

interface PresetCategory {
  id: string
  name: string
  icon: string
  color: string
}

/** 预设分类，顺序即默认排序 */
export const PRESET_CATEGORIES: PresetCategory[] = [
  { id: 'c_food', name: '餐饮', icon: '🍜', color: '#DB4241' },
  { id: 'c_grocery', name: '买菜', icon: '🥬', color: '#269E5F' },
  { id: 'c_transport', name: '交通', icon: '🚌', color: '#288DD4' },
  { id: 'c_shopping', name: '购物', icon: '🛒', color: '#CA4BB5' },
  { id: 'c_housing', name: '居住', icon: '🏠', color: '#7D5EE0' },
  { id: 'c_utilities', name: '水电燃气', icon: '💡', color: '#B38F12' },
  { id: 'c_telecom', name: '通讯', icon: '📱', color: '#1397A3' },
  { id: 'c_medical', name: '医疗', icon: '💊', color: '#DB4241' },
  { id: 'c_study', name: '学习', icon: '📚', color: '#288DD4' },
  { id: 'c_entertainment', name: '娱乐', icon: '🎮', color: '#DC701C' },
  { id: 'c_fashion', name: '服饰美容', icon: '👗', color: '#CA4BB5' },
  { id: 'c_gifts', name: '人情', icon: '🎁', color: '#DC701C' },
  { id: 'c_pet', name: '宠物', icon: '🐾', color: '#269E5F' },
  { id: OTHER_ID, name: '其他', icon: '📦', color: OTHER_COLOR },
]

/** 新增分类可选的 40 个图标（已避开 Windows 10 可能缺字的 emoji） */
export const EMOJIS: string[] = [
  '🍜', '🥬', '🚌', '🛒', '🏠', '💡', '📱', '💊', '📚', '🎮',
  '👗', '🎁', '🐾', '📦', '☕', '🍰', '🍎', '🚗', '⛽', '🚇',
  '✈️', '🏖️', '🎬', '🎵', '🏋️', '⚽', '🐶', '🐱', '🌱', '🛋️',
  '🧴', '💇', '💄', '👶', '🎓', '💼', '💻', '🔧', '🧾', '❤️',
]

export const PAYMENTS: PaymentMethod[] = ['wechat', 'alipay', 'cash', 'card', 'other']

export function createEmptyData(): LedgerData {
  const categories: Category[] = PRESET_CATEGORIES.map((c, index) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    color: c.color,
    order: index + 1,
    preset: true,
  }))
  return {
    schemaVersion: SCHEMA_VERSION,
    records: [],
    categories,
    settings: {
      lastCategoryId: 'c_food',
      lastPayment: null,
      lastBackupAt: null,
    },
  }
}
