import { apiRequest } from '@/lib/api'
import type {
  AdminInfo,
  AdminRole,
  AuditLogItem,
  CategoryOption,
  CategoryUsageItem,
  DashboardData,
  DateRange,
  Paginated,
  RecordItem,
  RecordsData,
  UserDetailData,
  UserListItem,
} from '@/types/api'

type Query = Record<string, string | number | undefined | null>

export function fetchDashboard(range: DateRange, token: string): Promise<DashboardData> {
  return apiRequest<DashboardData>('/api/admin/dashboard', {
    token,
    query: { from: range.from, to: range.to },
  })
}

export function fetchAnalytics(range: DateRange, token: string): Promise<DashboardData> {
  return apiRequest<DashboardData>('/api/admin/analytics', {
    token,
    query: { from: range.from, to: range.to },
  })
}

export function fetchUsers(
  query: Query,
  token: string,
): Promise<Paginated<UserListItem>> {
  return apiRequest<Paginated<UserListItem>>('/api/admin/users', { token, query })
}

export function fetchUserDetail(
  userId: string,
  query: Query,
  token: string,
): Promise<UserDetailData> {
  return apiRequest<UserDetailData>(`/api/admin/users/${encodeURIComponent(userId)}`, {
    token,
    query,
  })
}

export function fetchRecords(query: Query, token: string): Promise<RecordsData> {
  return apiRequest<RecordsData>('/api/admin/records', { token, query })
}

export function fetchRecordDetail(
  userId: string,
  recordId: string,
  token: string,
): Promise<RecordItem> {
  return apiRequest<{ record: RecordItem }>(
    `/api/admin/records/${encodeURIComponent(userId)}/${encodeURIComponent(recordId)}`,
    { token },
  ).then((data) => data.record)
}

export function fetchCategoryOptions(token: string): Promise<{ items: CategoryOption[] }> {
  return apiRequest<{ items: CategoryOption[] }>('/api/admin/category-options', { token })
}

export function fetchCategoryUsage(
  range: DateRange,
  token: string,
): Promise<{ range: DateRange; items: CategoryUsageItem[] }> {
  return apiRequest<{ range: DateRange; items: CategoryUsageItem[] }>(
    '/api/admin/categories',
    { token, query: { from: range.from, to: range.to } },
  )
}

export function fetchAdmins(
  token: string,
): Promise<{ admins: AdminInfo[]; roles: AdminRole[] }> {
  return apiRequest<{ admins: AdminInfo[]; roles: AdminRole[] }>('/api/admin/admins', { token })
}

export function createAdmin(
  body: { username: string; password: string; displayName?: string | null; roleCode: string },
  token: string,
): Promise<{ admin: AdminInfo }> {
  return apiRequest<{ admin: AdminInfo }>('/api/admin/admins', {
    method: 'POST',
    token,
    body,
  })
}

export function updateAdmin(
  adminId: string,
  body: { displayName?: string | null; roleCode?: string; status?: 'ACTIVE' | 'DISABLED' },
  token: string,
): Promise<{ admin: AdminInfo }> {
  return apiRequest<{ admin: AdminInfo }>(
    `/api/admin/admins/${encodeURIComponent(adminId)}`,
    { method: 'PATCH', token, body },
  )
}

export function resetAdminPassword(
  adminId: string,
  newPassword: string,
  token: string,
): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(
    `/api/admin/admins/${encodeURIComponent(adminId)}/reset-password`,
    { method: 'POST', token, body: { newPassword } },
  )
}

export function fetchAuditLogs(
  query: Query,
  token: string,
): Promise<Paginated<AuditLogItem>> {
  return apiRequest<Paginated<AuditLogItem>>('/api/admin/audit-logs', { token, query })
}
