import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { isMockApiEnabled } from '@/api/dataMode'

import { changeAdminOrderStatus, getAdminOrder, listAdminOrders, refundAdminOrder } from './api'
import { isOrderConflict, isProviderError } from './orderErrors'
import type {
  AdminOrder,
  AdminOrderQuery,
  AdminOrderStatus,
  AdminOrderSummary,
  OrderPaymentState,
} from './types'

const allowedPayments: Record<AdminOrderStatus, readonly OrderPaymentState[]> = {
  pending_payment: ['unpaid', 'pending', 'review'],
  cancelled: ['unpaid', 'pending', 'cancelled', 'review'],
  paid: ['paid', 'review'],
  processing: ['paid', 'review'],
  shipping: ['paid', 'review'],
  delivered: ['paid', 'review'],
  refunding: ['paid', 'review'],
  refunded: ['refunded', 'review'],
}

function validatePayment(order: AdminOrder | AdminOrderSummary) {
  const payment = 'payment' in order ? order.payment.status : order.payment_status
  if (!payment || !allowedPayments[order.status].includes(payment)) {
    throw new Error('Inconsistent order and payment status')
  }
}

function isDemoOrdersMode(): boolean {
  return import.meta.env.DEV && isMockApiEnabled()
}

export const adminOrderListKey = (query: AdminOrderQuery) =>
  ['admin', 'orders', 'list', query] as const

export function useAdminOrders(query: AdminOrderQuery) {
  const isDemo = isDemoOrdersMode()
  const result = useQuery({
    queryKey: adminOrderListKey(query),
    queryFn: async () => {
      const page =
        import.meta.env.DEV && isMockApiEnabled()
          ? await (await import('./mock')).getMockAdminOrders(query)
          : await listAdminOrders(query)
      page.items.forEach(validatePayment)
      return page
    },
    placeholderData: keepPreviousData,
  })
  return { ...result, source: isDemo ? ('demo' as const) : ('api' as const) }
}

export function useAdminOrder(id: number) {
  const isDemo = isDemoOrdersMode()
  const validId = Number.isInteger(id) && id > 0
  const result = useQuery({
    queryKey: ['admin', 'orders', 'detail', id],
    queryFn: async () => {
      if (!validId) return null
      const order =
        import.meta.env.DEV && isMockApiEnabled()
          ? await (await import('./mock')).getMockAdminOrder(id)
          : await getAdminOrder(id)
      if (order) validatePayment(order)
      return order
    },
  })
  return { ...result, source: isDemo ? ('demo' as const) : ('api' as const) }
}

type OrderOperation =
  | { kind: 'status'; id: number; status: AdminOrderStatus }
  | { kind: 'refund'; id: number }

async function performOrderOperation(operation: OrderOperation) {
  let order: AdminOrder
  if (import.meta.env.DEV && isMockApiEnabled()) {
    const { changeMockOrderStatus, refundMockOrder } = await import('./mock')
    order =
      operation.kind === 'status'
        ? await changeMockOrderStatus(operation.id, operation.status)
        : await refundMockOrder(operation.id)
  } else {
    order =
      operation.kind === 'status'
        ? await changeAdminOrderStatus(operation.id, operation.status)
        : await refundAdminOrder(operation.id)
  }
  validatePayment(order)
  return order
}

export function useAdminOrderActions() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: performOrderOperation,
    onSuccess: (order) => {
      client.setQueryData(['admin', 'orders', 'detail', order.id], order)
    },
    onSettled: async (order, error) => {
      if (error && !isOrderConflict(error) && !isProviderError(error)) return
      const queryKey =
        order?.status === 'refunding' ? ['admin', 'orders', 'list'] : ['admin', 'orders']
      await client.invalidateQueries({ queryKey })
    },
  })
}
