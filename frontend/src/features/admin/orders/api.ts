import { ApiError, apiClient } from '@/api/client'

import type { AdminOrder, AdminOrderQuery, AdminOrderResult, AdminOrderStatus } from './types'

export async function listAdminOrders(query: AdminOrderQuery): Promise<AdminOrderResult> {
  const params: Record<string, string | number> = {
    page: query.page,
    page_size: query.page_size,
  }
  const search = query.q.trim()
  if (search) params.q = search
  if (query.status !== 'all') params.status = query.status
  if (query.date_from) params.date_from = query.date_from
  if (query.date_to) params.date_to = query.date_to

  const response = await apiClient.get<AdminOrderResult>('/admin/orders', { params })
  return response.data
}

export async function getAdminOrder(id: number): Promise<AdminOrder | null> {
  try {
    const response = await apiClient.get<AdminOrder>(`/admin/orders/${id}`)
    return response.data
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

export async function changeAdminOrderStatus(
  id: number,
  status: AdminOrderStatus,
): Promise<AdminOrder> {
  const response = await apiClient.patch<AdminOrder>(`/admin/orders/${id}/status`, { status })
  return response.data
}

export async function refundAdminOrder(id: number): Promise<AdminOrder> {
  const response = await apiClient.post<AdminOrder>(`/admin/orders/${id}/refund`)
  return response.data
}

