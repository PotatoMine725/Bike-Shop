import type { LowStockVariant, ProductSaleLine, TopProductStat } from './productStats'

export const ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'processing',
  'shipping',
  'delivered',
  'cancelled',
  'refunding',
  'refunded',
] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

export interface DateRange {
  from: string
  to: string
}

export interface DashboardOrder {
  placed_on: string
  status: OrderStatus
  total: number
  items: readonly ProductSaleLine[]
}

export interface DashboardStats {
  revenue: number
  total_orders: number
  orders_by_status: Record<OrderStatus, number>
  top_products: TopProductStat[]
  low_stock_variants: LowStockVariant[]
}
