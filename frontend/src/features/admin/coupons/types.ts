export type CouponType = 'percent' | 'fixed'

export interface AdminCoupon {
  id: number
  code: string
  type: CouponType
  value: number
  min_order: number
  max_uses: number | null
  used_count: number
  is_active: boolean
  starts_at: string | null
  expires_at: string | null
  created_at: string
}

export interface AdminCouponQuery {
  q: string
  page: number
  page_size: number
}

export interface AdminCouponPage {
  items: AdminCoupon[]
  page: number
  page_size: number
  total: number
}

export interface CouponCreatePayload {
  code: string
  type: CouponType
  value: number
  min_order: number
  max_uses: number | null
  is_active: boolean
  starts_at: string | null
  expires_at: string | null
}

export type CouponPatchPayload = Partial<Omit<CouponCreatePayload, 'code'>>

export const defaultCouponQuery: AdminCouponQuery = {
  q: '',
  page: 1,
  page_size: 20,
}

