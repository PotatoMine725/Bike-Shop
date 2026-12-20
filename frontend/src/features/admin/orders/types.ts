export const ADMIN_ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'processing',
  'shipping',
  'delivered',
  'cancelled',
  'refunded',
] as const
export type AdminOrderStatus = (typeof ADMIN_ORDER_STATUSES)[number]
export type OrderPaymentState = 'unpaid' | 'paid' | 'refunded'

export interface AdminOrderItem {
  id: string
  product_name: string
  variant_label: string
  unit_price: number
  quantity: number
}

export interface AdminOrderHistory {
  from_status: AdminOrderStatus | null
  to_status: AdminOrderStatus
  changed_by: string
  created_at: string
}

export interface AdminOrder {
  id: string
  code: string
  created_at: string
  status: AdminOrderStatus
  payment_state: OrderPaymentState
  payment_method: 'stripe'
  refund_amount: number
  customer: { name: string; email: string }
  shipping_address: {
    recipient: string
    phone: string
    line: string
    district: string
    province: string
  }
  items: AdminOrderItem[]
  subtotal: number
  discount: number
  shipping_fee: number
  total: number
  note: string
  history: AdminOrderHistory[]
}

export interface AdminOrderFilters {
  q: string
  status: AdminOrderStatus | 'all'
  from: string
  to: string
}

export interface AdminOrderQuery extends AdminOrderFilters {
  page: number
  size: number
}

export interface AdminOrderResult {
  items: AdminOrder[]
  total: number
  page: number
  size: number
}

export const defaultOrderQuery: AdminOrderQuery = {
  q: '',
  status: 'all',
  from: '',
  to: '',
  page: 1,
  size: 10,
}
