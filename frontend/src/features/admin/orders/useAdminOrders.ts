import {
  keepPreviousData,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { isOrderConflict, isProviderError } from './orderErrors'
import type {
  AdminOrder,
  AdminOrderSummary,
  AdminOrderQuery,
  AdminOrderStatus,
  OrderPaymentState,
} from './types'

const expectedPayment: Record<AdminOrderStatus, OrderPaymentState> = {
  pending_payment: 'unpaid',
  cancelled: 'unpaid',
  paid: 'paid',
  processing: 'paid',
  shipping: 'paid',
  delivered: 'paid',
  refunding: 'paid',
  refunded: 'refunded',
}

function validatePayment(order: AdminOrder | AdminOrderSummary) {
  const payment = 'payment' in order ? order.payment.status : order.payment_status
  if (!payment || expectedPayment[order.status] !== payment) {
    throw new Error('Inconsistent order and payment status')
  }
}

export const adminOrderListKey = (query: AdminOrderQuery) =>
  ['admin', 'orders', 'list', query] as const

export function useAdminOrders(query: AdminOrderQuery) {
  const isDemo = import.meta.env.DEV
  const result = useQuery({
    queryKey: adminOrderListKey(query),
    queryFn: import.meta.env.DEV
      ? async () => {
          const { getMockAdminOrders } = await import('./mock')
          const page = await getMockAdminOrders(query)
          page.items.forEach(validatePayment)
          return page
        }
      : skipToken,
    placeholderData: isDemo ? keepPreviousData : undefined,
  })
  return { ...result, source: isDemo ? ('demo' as const) : ('unavailable' as const) }
}

export function useAdminOrder(id: number) {
  const isDemo = import.meta.env.DEV
  const result = useQuery({
    queryKey: ['admin', 'orders', 'detail', id],
    queryFn: import.meta.env.DEV
      ? async () => {
          const { getMockAdminOrder } = await import('./mock')
          const order = await getMockAdminOrder(id)
          if (order) validatePayment(order)
          return order
        }
      : skipToken,
  })
  return { ...result, source: isDemo ? ('demo' as const) : ('unavailable' as const) }
}

type OrderOperation =
  { kind: 'status'; id: number; status: AdminOrderStatus } | { kind: 'refund'; id: number }

async function performOrderOperation(operation: OrderOperation) {
  const { changeMockOrderStatus, refundMockOrder } = await import('./mock')
  const order =
    operation.kind === 'status'
      ? await changeMockOrderStatus(operation.id, operation.status)
      : await refundMockOrder(operation.id)
  validatePayment(order)
  return order
}

export function useAdminOrderActions() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: import.meta.env.DEV ? performOrderOperation : undefined,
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
