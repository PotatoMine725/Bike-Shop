import { messages } from '@/lib/messages'
import type { AdminOrderStatus, OrderPaymentState } from './types'

const statusColors: Record<AdminOrderStatus, string> = {
  pending_payment: 'bg-amber-50 text-amber-800',
  paid: 'bg-green-50 text-green-800',
  processing: 'bg-orange-50 text-orange-800',
  shipping: 'bg-blue-50 text-blue-800',
  delivered: 'bg-green-50 text-green-800',
  cancelled: 'bg-neutral-100 text-neutral-600',
  refunding: 'bg-amber-50 text-amber-800',
  refunded: 'bg-neutral-100 text-neutral-700',
}

export function OrderStatusBadge({ status }: { status: AdminOrderStatus }) {
  return (
    <span
      className={`inline-flex rounded-sm px-2 py-1 text-xs font-medium whitespace-nowrap ${statusColors[status]}`}
    >
      {messages.adminOrderManagement.statusLabels[status]}
    </span>
  )
}

export function OrderPaymentLabel({ state }: { state: OrderPaymentState }) {
  const tone =
    state === 'paid'
      ? 'text-green-800'
      : state === 'review'
        ? 'text-amber-800'
        : 'text-[color:var(--admin-color-muted)]'
  return (
    <span className={`text-xs font-medium whitespace-nowrap ${tone}`}>
      {messages.adminOrderManagement.paymentLabels[state]}
    </span>
  )
}
