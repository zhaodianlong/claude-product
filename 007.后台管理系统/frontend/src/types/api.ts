export interface AdminRole {
  code: string
  name: string
  description?: string | null
}

export interface AdminInfo {
  id: string
  username: string
  displayName: string | null
  role: AdminRole
  status?: 'ACTIVE' | 'DISABLED'
  lastLoginAt?: string | null
  lastLoginIp?: string | null
  passwordChangedAt?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface LoginResult {
  token: string
  tokenType: string
  expiresAt: string
  admin: AdminInfo
}

export interface DateRange {
  from: string
  to: string
}

export interface RecordItem {
  userId: string
  account: string
  id: string
  amount: number
  categoryId: string
  categoryName: string | null
  categoryIcon: string | null
  categoryColor: string | null
  spendDate: string
  recordTime: string | null
  note: string
  payment: string | null
  createdAt: string
  updatedAt: string
}

export interface CategoryStat {
  categoryId: string
  name: string
  icon: string | null
  color: string | null
  totalCents: number
  count: number
  percentage: number
}

export interface UserRankItem {
  userId: string
  account: string
  totalCents: number
  count: number
}

export interface UserListItem {
  id: string
  account: string
  createdAt: string
  updatedAt: string
  lastLoginAt: string | null
  recordCount: number
  totalCents: number
}

export interface RecentUserItem {
  id: string
  account: string
  createdAt: string
  updatedAt: string
  lastLoginAt: string | null
}

export interface DashboardData {
  range: DateRange
  metrics: {
    totalUsers: number
    newUsers: number
    activeUsers: number
    usersWithRecords: number
    totalExpenseCents: number
    recordCount: number
    avgPerRecordCents: number
    avgPerUserCents: number
    avgPerBillingUserCents: number
    maxExpenseDay: { date: string; totalCents: number } | null
  }
  userTrend: { date: string; count: number }[]
  expenseTrend: { date: string; totalCents: number; count: number }[]
  topCategories: CategoryStat[]
  topUsers: UserRankItem[]
  recentUsers: RecentUserItem[]
  recentRecords: RecordItem[]
}

export interface Paginated<T> {
  page: number
  pageSize: number
  total: number
  totalPages: number
  items: T[]
}

export interface UserDetailData {
  user: {
    id: string
    account: string
    createdAt: string
    updatedAt: string
    lastLoginAt: string | null
  }
  settings: {
    lastCategoryId: string | null
    lastCategoryName: string | null
    lastPayment: string | null
    lastBackupAt: string | null
  }
  range: DateRange | null
  summary: {
    totalCents: number
    count: number
    firstSpendDate: string | null
    lastSpendDate: string | null
  }
  categories: CategoryStat[]
  monthlyTrend: { month: string; totalCents: number; count: number }[]
  recentRecords: RecordItem[]
}

export interface RecordsData extends Paginated<RecordItem> {
  summary: { count: number; totalCents: number }
}

export interface CategoryOption {
  categoryId: string
  name: string
  icon: string | null
  color: string | null
  preset: boolean
  ownerCount: number
}

export interface CategoryUsageItem {
  categoryId: string
  name: string
  icon: string | null
  color: string | null
  preset: boolean
  ownerCount: number
  usedByUsers: number
  recordCount: number
  totalCents: number
}

export interface AuditLogItem {
  id: string
  adminUserId: string | null
  adminUsername: string | null
  action: string
  targetType: string | null
  targetId: string | null
  result: 'SUCCESS' | 'FAILURE' | 'DENIED'
  ipAddress: string | null
  userAgent: string | null
  detail: unknown
  createdAt: string
}
