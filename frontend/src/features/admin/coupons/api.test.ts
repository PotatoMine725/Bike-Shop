import { apiClient } from '@/api/client'

import {
  createAdminCoupon,
  deleteAdminCoupon,
  listAdminCoupons,
  updateAdminCoupon,
} from './api'
import { defaultCouponQuery } from './types'

afterEach(() => vi.restoreAllMocks())

test('lists admin coupons omitting empty q and passing page/page_size', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: { items: [], page: 1, page_size: 20, total: 0 },
  })

  await listAdminCoupons(defaultCouponQuery)
  expect(get).toHaveBeenCalledWith('/admin/coupons', {
    params: { page: 1, page_size: 20 },
  })

  get.mockResolvedValueOnce({ data: { items: [], page: 2, page_size: 10, total: 15 } })
  await listAdminCoupons({ q: '  sale10  ', page: 2, page_size: 10 })
  expect(get).toHaveBeenLastCalledWith('/admin/coupons', {
    params: { q: 'sale10', page: 2, page_size: 10 },
  })
})

test('creates, patches, and deletes admin coupons with exact backend endpoints', async () => {
  const sample = {
    id: 3,
    code: 'SALE10',
    type: 'percent' as const,
    value: 10,
    min_order: 500_000,
    max_uses: 100,
    used_count: 2,
    is_active: true,
    starts_at: '2026-12-31T00:00:00Z',
    expires_at: '2027-01-31T23:59:00Z',
    created_at: '2026-12-31T00:00:00Z',
  }
  const post = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({ data: sample })
  const patch = vi.spyOn(apiClient, 'patch').mockResolvedValueOnce({
    data: { ...sample, is_active: false },
  })
  const del = vi.spyOn(apiClient, 'delete').mockResolvedValueOnce({ data: undefined })

  const created = await createAdminCoupon({
    code: 'SALE10',
    type: 'percent',
    value: 10,
    min_order: 500_000,
    max_uses: 100,
    is_active: true,
    starts_at: '2026-12-31T00:00:00Z',
    expires_at: '2027-01-31T23:59:00Z',
  })
  expect(created.code).toBe('SALE10')
  expect(post).toHaveBeenCalledWith('/admin/coupons', expect.objectContaining({ code: 'SALE10' }))

  const updated = await updateAdminCoupon(3, { is_active: false, max_uses: null })
  expect(updated.is_active).toBe(false)
  expect(patch).toHaveBeenCalledWith('/admin/coupons/3', { is_active: false, max_uses: null })

  await deleteAdminCoupon(3)
  expect(del).toHaveBeenCalledWith('/admin/coupons/3')
})

