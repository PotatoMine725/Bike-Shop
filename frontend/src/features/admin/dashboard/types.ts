export const ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'processing',
  'shipping',
  'delivered',
  'cancelled',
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
}

export interface DashboardStats {
  revenue: number
  total_orders: number
  orders_by_status: Record<OrderStatus, number>
}
