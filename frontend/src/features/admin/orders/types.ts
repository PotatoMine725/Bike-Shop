export const ADMIN_ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'processing',
  'shipping',
  'delivered',
  'cancelled',
  'refunding',
  'refunded',
] as const
export type AdminOrderStatus = (typeof ADMIN_ORDER_STATUSES)[number]
export type OrderPaymentState = 'unpaid' | 'pending' | 'paid' | 'cancelled' | 'refunded' | 'review'

export interface AdminOrderPayment {
  status: OrderPaymentState
  review_reason?: string | null
  stripe_payment_intent_id?: string | null
  stripe_refund_id?: string | null
  paid_at?: string | null
  refunded_at?: string | null
}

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
  changed_by: string | null
  created_at: string
}

export interface AdminOrderSummary {
  id: number
  code: string
  created_at: string
  status: AdminOrderStatus
  payment_status: OrderPaymentState
  total: number
  contact_email: string | null
  recipient: string
}

export interface AdminOrder extends Omit<AdminOrderSummary, 'payment_status' | 'recipient'> {
  payment: AdminOrderPayment
  user: { id: string | number; username: string; email: string | null } | null
  shipping_address: {
    recipient: string
    phone: string
    line: string
    ward: string
    district: string | null
    province: string
  }
  items: AdminOrderItem[]
  subtotal: number
  discount: number
  shipping_fee: number
  note: string | null
  history: AdminOrderHistory[]
}

export interface AdminOrderFilters {
  q: string
  status: AdminOrderStatus | 'all'
  date_from: string
  date_to: string
}

export interface AdminOrderQuery extends AdminOrderFilters {
  page: number
  page_size: number
}

export interface AdminOrderResult {
  items: AdminOrderSummary[]
  total: number
  page: number
  page_size: number
}

export const defaultOrderQuery: AdminOrderQuery = {
  q: '',
  status: 'all',
  date_from: '',
  date_to: '',
  page: 1,
  page_size: 10,
}
