import { ApiError, apiClient } from '@/api/client'

import {
  changeAdminOrderStatus,
  getAdminOrder,
  listAdminOrders,
  refundAdminOrder,
} from './api'
import { defaultOrderQuery } from './types'

afterEach(() => vi.restoreAllMocks())

test('omits empty filters and status=all when listing admin orders', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: { items: [], total: 0, page: 1, page_size: 10 },
  })

  await listAdminOrders({
    ...defaultOrderQuery,
    q: '   ',
    status: 'all',
    date_from: '',
    date_to: '',
  })

  expect(get).toHaveBeenCalledWith('/admin/orders', {
    params: { page: 1, page_size: 10 },
  })
})

test('forwards non-empty search, status and date filters to GET /admin/orders', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: { items: [], total: 0, page: 2, page_size: 10 },
  })

  await listAdminOrders({
    q: '  BK2612 ',
    status: 'paid',
    date_from: '2026-12-01',
    date_to: '2026-12-25',
    page: 2,
    page_size: 10,
  })

  expect(get).toHaveBeenCalledWith('/admin/orders', {
    params: {
      q: 'BK2612',
      status: 'paid',
      date_from: '2026-12-01',
      date_to: '2026-12-25',
      page: 2,
      page_size: 10,
    },
  })
})

test('returns null when GET /admin/orders/{id} responds with 404', async () => {
  vi.spyOn(apiClient, 'get').mockRejectedValueOnce(new ApiError('Not found', 404, 'order_not_found'))
  await expect(getAdminOrder(999)).resolves.toBeNull()
})

test('sends PATCH status and POST refund to the real admin order endpoints', async () => {
  const patch = vi.spyOn(apiClient, 'patch').mockResolvedValueOnce({ data: { id: 42 } })
  const post = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({ data: { id: 42 } })

  await changeAdminOrderStatus(42, 'shipping')
  await refundAdminOrder(42)

  expect(patch).toHaveBeenCalledWith('/admin/orders/42/status', { status: 'shipping' })
  expect(post).toHaveBeenCalledWith('/admin/orders/42/refund')
})

