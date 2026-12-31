import { apiClient } from '@/api/client'

import type {
  AdminCoupon,
  AdminCouponPage,
  AdminCouponQuery,
  CouponCreatePayload,
  CouponPatchPayload,
} from './types'

export async function listAdminCoupons(query: AdminCouponQuery): Promise<AdminCouponPage> {
  const params: Record<string, string | number> = {
    page: query.page,
    page_size: query.page_size,
  }
  const trimmedQ = query.q.trim()
  if (trimmedQ) params.q = trimmedQ

  const { data } = await apiClient.get<AdminCouponPage>('/admin/coupons', { params })
  return data
}

export async function createAdminCoupon(payload: CouponCreatePayload): Promise<AdminCoupon> {
  const { data } = await apiClient.post<AdminCoupon>('/admin/coupons', payload)
  return data
}

export async function updateAdminCoupon(
  couponId: number,
  payload: CouponPatchPayload,
): Promise<AdminCoupon> {
  const { data } = await apiClient.patch<AdminCoupon>(`/admin/coupons/${couponId}`, payload)
  return data
}

export async function deleteAdminCoupon(couponId: number): Promise<void> {
  await apiClient.delete(`/admin/coupons/${couponId}`)
}

