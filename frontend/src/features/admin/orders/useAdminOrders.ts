import {
  keepPreviousData,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { isOrderConflict, isProviderError } from './orderErrors'
import type { AdminOrderQuery, AdminOrderStatus } from './types'

export const adminOrderListKey = (query: AdminOrderQuery) =>
  ['admin', 'orders', 'list', query] as const

export function useAdminOrders(query: AdminOrderQuery) {
  const isDemo = import.meta.env.DEV
  const result = useQuery({
    queryKey: adminOrderListKey(query),
    queryFn: import.meta.env.DEV
      ? async () => (await import('./mock')).getMockAdminOrders(query)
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
      ? async () => (await import('./mock')).getMockAdminOrder(id)
      : skipToken,
  })
  return { ...result, source: isDemo ? ('demo' as const) : ('unavailable' as const) }
}

type OrderOperation =
  { kind: 'status'; id: number; status: AdminOrderStatus } | { kind: 'refund'; id: number }

async function performOrderOperation(operation: OrderOperation) {
  const { changeMockOrderStatus, refundMockOrder } = await import('./mock')
  return operation.kind === 'status'
    ? changeMockOrderStatus(operation.id, operation.status)
    : refundMockOrder(operation.id)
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
