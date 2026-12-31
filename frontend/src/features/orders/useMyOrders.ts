import {
  keepPreviousData,
  QueryClient,
  QueryClientContext,
  useMutation,
  useQuery,
} from '@tanstack/react-query'
import { useCallback, useContext, useMemo, useState } from 'react'

import { isMockApiEnabled } from '@/api/dataMode'
import {
  cancelMyOrder,
  fetchMyOrders,
  fetchOrderDetail,
  getApiErrorStatus,
  getMockOrderDetail,
  getMockOrdersList,
  isUnauthorizedError,
  type OrderDetail,
  type OrderListResponse,
} from '@/features/orders/ordersApi'
import { messages } from '@/lib/messages'
import { useAuthStore } from '@/stores/authStore'

const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})

export function useMyOrders(
  params: { page: number; pageSize: number; status?: string },
  mockCancelledCodes: ReadonlySet<string>,
) {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const useFallbackMock = !contextClient || isMockApiEnabled()

  const accessToken = useAuthStore((state) => state.accessToken)
  const [authExpiredToken, setAuthExpiredToken] = useState<string | null | undefined>(undefined)

  const authBlocked =
    authExpiredToken !== undefined && (!accessToken || accessToken === authExpiredToken)

  const queryKey = useMemo(
    () =>
      ['orders', 'list', params.page, params.pageSize, params.status ?? '', accessToken ?? 'anon'] as const,
    [accessToken, params.page, params.pageSize, params.status],
  )

  const query = useQuery<OrderListResponse>(
    {
      queryKey,
      enabled: !useFallbackMock && !authBlocked,
      placeholderData: keepPreviousData,
      retry: false,
      queryFn: async ({ signal }) => {
        try {
          return await fetchMyOrders(params, signal)
        } catch (error) {
          if (isUnauthorizedError(error)) {
            setAuthExpiredToken(accessToken)
          }
          throw error
        }
      },
    },
    queryClient,
  )

  const markAuthRequired = useCallback(() => {
    setAuthExpiredToken(accessToken)
  }, [accessToken])

  const retry = useCallback(() => {
    setAuthExpiredToken(undefined)
    if (!useFallbackMock) {
      void query.refetch()
    }
  }, [query, useFallbackMock])

  const data = useFallbackMock
    ? getMockOrdersList(params, mockCancelledCodes)
    : (query.data ?? null)

  const isAuthRequired =
    !useFallbackMock && (authBlocked || isUnauthorizedError(query.error))

  return {
    data,
    isLoading: !useFallbackMock && !isAuthRequired && query.isPending,
    isFetching: !useFallbackMock && !isAuthRequired && query.isPlaceholderData,
    isAuthRequired,
    isError: !useFallbackMock && !isAuthRequired && query.isError,
    retry,
    markAuthRequired,
  }
}

export function useOrderDetail(
  code: string | null,
  mockCancelledCodes: ReadonlySet<string>,
  onAuthRequired?: () => void,
) {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const useFallbackMock = !contextClient || isMockApiEnabled()

  const accessToken = useAuthStore((state) => state.accessToken)
  const queryKey = useMemo(
    () => ['orders', 'detail', code ?? '', accessToken ?? 'anon'] as const,
    [accessToken, code],
  )

  const query = useQuery<OrderDetail>(
    {
      queryKey,
      enabled: Boolean(code) && !useFallbackMock,
      retry: false,
      queryFn: async ({ signal }) => {
        try {
          return await fetchOrderDetail(code!, signal)
        } catch (error) {
          if (isUnauthorizedError(error)) {
            onAuthRequired?.()
          }
          throw error
        }
      },
    },
    queryClient,
  )

  const setOrderDetail = useCallback(
    (updated: OrderDetail) => {
      queryClient.setQueryData(queryKey, updated)
    },
    [queryClient, queryKey],
  )

  const order = useFallbackMock
    ? code
      ? getMockOrderDetail(code, mockCancelledCodes)
      : null
    : (query.data ?? null)

  return {
    order,
    isLoading: !useFallbackMock && Boolean(code) && query.isPending,
    isError: !useFallbackMock && Boolean(code) && query.isError && !isUnauthorizedError(query.error),
    retry: () => {
      if (!useFallbackMock && code) {
        void query.refetch()
      }
    },
    setOrderDetail,
  }
}

export function useCancelMyOrder({
  onSuccess,
  onAuthRequired,
}: {
  onSuccess?: (updated: OrderDetail) => void
  onAuthRequired?: () => void
} = {}) {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const [feedback, setFeedback] = useState<{
    code: string
    kind: 'success' | 'info' | 'error'
    message: string
  } | null>(null)

  const mutation = useMutation<OrderDetail, unknown, string>(
    {
      mutationFn: async (code: string) => {
        setFeedback(null)
        return cancelMyOrder(code)
      },
      onSuccess: (updated, code) => {
        onSuccess?.(updated)
        setFeedback({ code, kind: 'success', message: messages.ordersCancelSuccess })
        void queryClient.invalidateQueries({ queryKey: ['orders', 'list'] })
      },
      onError: async (error, code) => {
        const status = getApiErrorStatus(error)
        if (status === 401) {
          onAuthRequired?.()
          return
        }

        if (status === 409) {
          try {
            const latest = await fetchOrderDetail(code)
            onSuccess?.(latest)
            void queryClient.invalidateQueries({ queryKey: ['orders', 'list'] })
            setFeedback({ code, kind: 'info', message: messages.ordersCancelStatusRefreshed })
            return
          } catch {
            // Fall through to generic error
          }
        } else {
          void queryClient.invalidateQueries({ queryKey: ['orders', 'detail', code] })
          void queryClient.invalidateQueries({ queryKey: ['orders', 'list'] })
        }

        setFeedback({ code, kind: 'error', message: messages.ordersCancelError })
      },
    },
    queryClient,
  )

  return {
    cancelOrder: (code: string) => {
      if (!code || mutation.isPending) return
      mutation.mutate(code)
    },
    isCancelling: mutation.isPending,
    feedback,
    clearFeedback: () => setFeedback(null),
  }
}
