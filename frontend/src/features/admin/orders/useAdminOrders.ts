import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  changeMockOrderStatus,
  getMockAdminOrder,
  getMockAdminOrders,
  refundMockOrder,
} from './mock'
import type { AdminOrderQuery, AdminOrderStatus } from './types'

export const adminOrderListKey = (query: AdminOrderQuery) =>
  ['admin', 'orders', 'list', query] as const

export function useAdminOrders(query: AdminOrderQuery) {
  const isDemo = import.meta.env.DEV
  const result = useQuery({
    queryKey: adminOrderListKey(query),
    queryFn: isDemo ? () => getMockAdminOrders(query) : skipToken,
  })
  return { ...result, source: isDemo ? ('demo' as const) : ('unavailable' as const) }
}

export function useAdminOrder(id: string) {
  const isDemo = import.meta.env.DEV
  const result = useQuery({
    queryKey: ['admin', 'orders', 'detail', id],
    queryFn: isDemo ? () => getMockAdminOrder(id) : skipToken,
  })
  return { ...result, source: isDemo ? ('demo' as const) : ('unavailable' as const) }
}

type OrderOperation =
  { kind: 'status'; id: string; status: AdminOrderStatus } | { kind: 'refund'; id: string }

async function performOrderOperation(operation: OrderOperation) {
  return operation.kind === 'status'
    ? changeMockOrderStatus(operation.id, operation.status)
    : refundMockOrder(operation.id)
}

export function useAdminOrderActions() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: import.meta.env.DEV ? performOrderOperation : undefined,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['admin', 'orders'] })
    },
  })
}
