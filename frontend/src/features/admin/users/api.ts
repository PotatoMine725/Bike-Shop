import { apiClient } from '@/api/client'
import type { AdminUser, AdminUserPatch, AdminUserQuery, AdminUserResult } from './types'

export async function listAdminUsers(query: AdminUserQuery): Promise<AdminUserResult> {
  const params: Record<string, string | number> = {
    role: query.role,
    status: query.status,
    page: query.page,
    size: query.size,
  }
  const search = query.q.trim()
  if (search) params.q = search

  const response = await apiClient.get<AdminUserResult>('/admin/users', { params })
  return response.data
}

export async function updateAdminUser(id: string, patch: AdminUserPatch): Promise<AdminUser> {
  const response = await apiClient.patch<AdminUser>(`/admin/users/${id}`, patch)
  return response.data
}
