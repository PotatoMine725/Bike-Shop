import { messages } from '@/lib/messages'
import type { AdminOrder, AdminOrderStatus } from './types'

const nextStatuses: Record<AdminOrderStatus, readonly AdminOrderStatus[]> = {
  pending_payment: ['cancelled'],
  paid: ['processing'],
  processing: ['shipping'],
  shipping: ['delivered'],
  delivered: [],
  cancelled: [],
  refunding: [],
  refunded: [],
}

export function allowedNextStatuses(status: AdminOrderStatus): readonly AdminOrderStatus[] {
  return nextStatuses[status]
}

export function canRefundOrder(order: AdminOrder): boolean {
  return (
    order.payment.status === 'paid' && (order.status === 'paid' || order.status === 'processing')
  )
}

export function canRetryRefund(order: AdminOrder): boolean {
  return (
    order.status === 'refunding' &&
    order.payment.status === 'paid' &&
    order.payment.stripe_refund_id === null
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
    throw Object.assign(new Error('Invalid order status transition'), {
      status: 409,
      code: 'invalid_status_transition',
    })
  return appendStatus(order, status, now)
}

export function refundOrder(order: AdminOrder, now = new Date()): AdminOrder {
  if (!canRefundOrder(order))
    throw Object.assign(new Error('Order is not refundable'), {
      status: 409,
      code: 'order_not_refundable',
    })
  return appendStatus(order, 'refunding', now)
}

export function completeRefund(order: AdminOrder, now = new Date()): AdminOrder {
  if (order.status !== 'refunding') throw new Error('No pending refund')
  return {
    ...appendStatus(order, 'refunded', now),
    payment: { ...order.payment, status: 'refunded' },
  }
}
