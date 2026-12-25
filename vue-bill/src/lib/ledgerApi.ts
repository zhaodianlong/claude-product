import { apiRequest } from './api'
import type { Category, Settings } from '@/types/ledger'
import type {
  ApiRecord,
  HomeData,
  RecordPayload,
  StatsData,
} from '@/types/api'

function monthQuery(month: string): string {
  return `?month=${encodeURIComponent(month)}`
}

export function fetchHome(token: string, month: string): Promise<HomeData> {
  return apiRequest<HomeData>(`/api/home${monthQuery(month)}`, { token })
}

export function fetchStats(token: string, month: string): Promise<StatsData> {
  return apiRequest<StatsData>(`/api/stats${monthQuery(month)}`, { token })
}

export async function fetchRecord(token: string, id: string): Promise<ApiRecord> {
  const data = await apiRequest<{ record: ApiRecord }>(
    `/api/records/${encodeURIComponent(id)}`,
    { token },
  )
  return data.record
}

export async function createRecordRequest(
  token: string,
  payload: RecordPayload,
): Promise<ApiRecord> {
  const data = await apiRequest<{ record: ApiRecord }>('/api/records', {
    method: 'POST',
    body: payload,
    token,
  })
  return data.record
}

export async function updateRecordRequest(
  token: string,
  id: string,
  payload: RecordPayload,
): Promise<ApiRecord> {
  const data = await apiRequest<{ record: ApiRecord }>(
    `/api/records/${encodeURIComponent(id)}`,
    { method: 'PUT', body: payload, token },
  )
  return data.record
}

export async function deleteRecordRequest(token: string, id: string): Promise<void> {
  await apiRequest<{ id: string }>(`/api/records/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    token,
  })
}

export async function fetchCategories(token: string): Promise<Category[]> {
  const data = await apiRequest<{ categories: Category[] }>('/api/categories', { token })
  return data.categories
}

export async function fetchSettings(token: string): Promise<Settings> {
  const data = await apiRequest<{ settings: Settings }>('/api/settings', { token })
  return data.settings
}
