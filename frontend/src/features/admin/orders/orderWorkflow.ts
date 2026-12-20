import { messages } from '@/lib/messages'
import type { AdminOrder, AdminOrderStatus } from './types'

const nextStatuses: Record<AdminOrderStatus, readonly AdminOrderStatus[]> = {
  pending_payment: ['cancelled'],
  paid: ['processing', 'cancelled'],
  processing: ['shipping', 'cancelled'],
  shipping: ['delivered'],
  delivered: [],
  cancelled: [],
  refunded: [],
}

export function allowedNextStatuses(status: AdminOrderStatus): readonly AdminOrderStatus[] {
  return nextStatuses[status]
}

export function canRefundOrder(order: AdminOrder): boolean {
  return (
    order.payment_state === 'paid' &&
    order.status !== 'pending_payment' &&
    order.status !== 'refunded'
  )
}

function appendStatus(order: AdminOrder, status: AdminOrderStatus, now: Date): AdminOrder {
  return {
    ...order,
    status,
    history: [
      ...order.history,
      {
        from_status: order.status,
        to_status: status,
        changed_by: messages.adminOrderManagement.adminActor,
        created_at: now.toISOString(),
      },
    ],
  }
}

export function changeOrderStatus(
  order: AdminOrder,
  status: AdminOrderStatus,
  now = new Date(),
): AdminOrder {
  if (!allowedNextStatuses(order.status).includes(status))
    throw new Error('Invalid order status transition')
  return appendStatus(order, status, now)
}

export function refundOrder(order: AdminOrder, now = new Date()): AdminOrder {
  if (!canRefundOrder(order)) throw new Error('Order is not refundable')
  return {
    ...appendStatus(order, 'refunded', now),
    payment_state: 'refunded',
    refund_amount: order.total,
  }
}
