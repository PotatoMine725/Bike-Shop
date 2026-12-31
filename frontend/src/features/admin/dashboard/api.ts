import { apiClient } from '@/api/client'

import type { LowStockVariant } from './productStats'
import { ORDER_STATUSES, type DashboardStats, type DateRange, type OrderStatus } from './types'

interface RawTopProductStat {
  product_id: number
  product_name: string
  quantity_sold: number
}

interface RawDashboardStatsResponse {
  revenue: number
  total_orders: number
  orders_by_status: Partial<Record<OrderStatus, number>>
  top_products: RawTopProductStat[]
  low_stock_variants: LowStockVariant[]
}

export async function getAdminDashboardStats(range: DateRange): Promise<DashboardStats> {
  const { data } = await apiClient.get<RawDashboardStatsResponse>('/admin/stats', {
    params: { from: range.from, to: range.to },
  })

  const ordersByStatus = Object.fromEntries(
    ORDER_STATUSES.map((status) => [status, data.orders_by_status?.[status] ?? 0]),
  ) as Record<OrderStatus, number>

  return {
    revenue: data.revenue,
    total_orders: data.total_orders,
    orders_by_status: ordersByStatus,
    top_products: (data.top_products ?? []).map((item) => ({
      product_id: String(item.product_id),
      product_name: item.product_name,
      quantity_sold: item.quantity_sold,
    })),
    low_stock_variants: data.low_stock_variants ?? [],
  }
}

