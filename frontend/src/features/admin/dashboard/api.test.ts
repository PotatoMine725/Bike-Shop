import { apiClient } from '@/api/client'

import { getAdminDashboardStats } from './api'

afterEach(() => vi.restoreAllMocks())

test('fetches /admin/stats with from/to params and maps product_id to string and all 8 statuses', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: {
      revenue: 38_500_000,
      total_orders: 4,
      orders_by_status: {
        pending_payment: 1,
        paid: 1,
        processing: 0,
        shipping: 0,
        delivered: 1,
        cancelled: 0,
        refunding: 1,
        refunded: 0,
      },
      top_products: [{ product_id: 31, product_name: 'Xe đạp road A', quantity_sold: 2 }],
      low_stock_variants: [
        { sku: 'ROAD-A-M-DEN', product_name: 'Xe đạp road A', variant_label: 'M / Đen', stock: 2 },
      ],
    },
  })

  const stats = await getAdminDashboardStats({ from: '2026-12-24', to: '2026-12-30' })

  expect(get).toHaveBeenCalledWith('/admin/stats', {
    params: { from: '2026-12-24', to: '2026-12-30' },
  })
  expect(stats).toEqual({
    revenue: 38_500_000,
    total_orders: 4,
    orders_by_status: {
      pending_payment: 1,
      paid: 1,
      processing: 0,
      shipping: 0,
      delivered: 1,
      cancelled: 0,
      refunding: 1,
      refunded: 0,
    },
    top_products: [{ product_id: '31', product_name: 'Xe đạp road A', quantity_sold: 2 }],
    low_stock_variants: [
      { sku: 'ROAD-A-M-DEN', product_name: 'Xe đạp road A', variant_label: 'M / Đen', stock: 2 },
    ],
  })
})

test('fills missing order statuses with zero when mapping backend stats', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: {
      revenue: 0,
      total_orders: 0,
      orders_by_status: {},
      top_products: [],
      low_stock_variants: [],
    },
  })

  const stats = await getAdminDashboardStats({ from: '2026-12-01', to: '2026-12-07' })

  expect(stats.orders_by_status).toEqual({
    pending_payment: 0,
    paid: 0,
    processing: 0,
    shipping: 0,
    delivered: 0,
    cancelled: 0,
    refunding: 0,
    refunded: 0,
  })
})

