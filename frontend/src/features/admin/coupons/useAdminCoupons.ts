import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createAdminCoupon,
  deleteAdminCoupon,
  listAdminCoupons,
  updateAdminCoupon,
} from './api'
import type { AdminCouponQuery, CouponCreatePayload, CouponPatchPayload } from './types'

export function useAdminCoupons(query: AdminCouponQuery) {
  return useQuery({
    queryKey: ['admin', 'coupons', query],
    queryFn: () => listAdminCoupons(query),
    placeholderData: keepPreviousData,
  })
}

export function useAdminCouponMutations() {
  const client = useQueryClient()
  const invalidate = () => client.invalidateQueries({ queryKey: ['admin', 'coupons'] })

  const create = useMutation({
    mutationFn: (payload: CouponCreatePayload) => createAdminCoupon(payload),
    onSuccess: invalidate,
  })

  const update = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: CouponPatchPayload }) =>
      updateAdminCoupon(id, payload),
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: (id: number) => deleteAdminCoupon(id),
    onSuccess: invalidate,
  })

  return { create, update, remove }
}

