import { getBusinessDate, shiftDate } from './dates'
import type { DashboardOrder, DashboardStats, DateRange, OrderStatus } from './types'

const REVENUE_STATUSES = new Set<OrderStatus>(['paid', 'processing', 'shipping', 'delivered'])

const demoOrders = [
  { daysAgo: 0, status: 'paid', total: 8_490_000 },
  { daysAgo: 0, status: 'pending_payment', total: 690_000 },
  { daysAgo: 1, status: 'processing', total: 12_500_000 },
  { daysAgo: 1, status: 'delivered', total: 1_350_000 },
  { daysAgo: 2, status: 'shipping', total: 6_790_000 },
  { daysAgo: 2, status: 'paid', total: 450_000 },
  { daysAgo: 3, status: 'delivered', total: 15_900_000 },
  { daysAgo: 3, status: 'cancelled', total: 2_250_000 },
  { daysAgo: 4, status: 'processing', total: 4_290_000 },
  { daysAgo: 4, status: 'delivered', total: 720_000 },
  { daysAgo: 5, status: 'shipping', total: 9_900_000 },
  { daysAgo: 5, status: 'refunded', total: 1_150_000 },
  { daysAgo: 6, status: 'delivered', total: 7_690_000 },
  { daysAgo: 6, status: 'pending_payment', total: 380_000 },
  { daysAgo: 8, status: 'delivered', total: 19_500_000 },
  { daysAgo: 10, status: 'delivered', total: 8_950_000 },
  { daysAgo: 12, status: 'delivered', total: 1_290_000 },
  { daysAgo: 15, status: 'refunded', total: 5_990_000 },
  { daysAgo: 18, status: 'delivered', total: 11_200_000 },
  { daysAgo: 22, status: 'cancelled', total: 890_000 },
  { daysAgo: 25, status: 'delivered', total: 4_590_000 },
  { daysAgo: 29, status: 'delivered', total: 6_290_000 },
] as const satisfies readonly { daysAgo: number; status: OrderStatus; total: number }[]

export function aggregateDashboardStats(
  orders: readonly DashboardOrder[],
  range: DateRange,
): DashboardStats {
  const stats: DashboardStats = {
    revenue: 0,
    total_orders: 0,
    orders_by_status: {
      pending_payment: 0,
      paid: 0,
      processing: 0,
      shipping: 0,
      delivered: 0,
      cancelled: 0,
      refunded: 0,
    },
  }

  for (const order of orders) {
    if (order.placed_on < range.from || order.placed_on > range.to) continue

    stats.total_orders += 1
    stats.orders_by_status[order.status] += 1
    if (REVENUE_STATUSES.has(order.status)) stats.revenue += order.total
  }

  return stats
}

export function getMockDashboardStats(range: DateRange, now = new Date()): Promise<DashboardStats> {
  const today = getBusinessDate(now)
  const orders = demoOrders.map((order) => ({
    placed_on: shiftDate(today, -order.daysAgo),
    status: order.status,
    total: order.total,
  }))

  return Promise.resolve(aggregateDashboardStats(orders, range))
}
