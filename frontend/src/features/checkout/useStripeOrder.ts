import {
  QueryClient,
  QueryClientContext,
  useMutation,
  useQuery,
} from '@tanstack/react-query'
import { useCallback, useContext, useMemo, useRef, useState } from 'react'

import { isMockApiEnabled } from '@/api/dataMode'
import {
  cancelPendingOrder,
  fetchOrderStatus,
  getApiErrorStatus,
  getMockOrderStatus,
  isUnauthorizedError,
  type OrderPaymentStatusView,
} from '@/features/checkout/stripeOrderApi'
import { messages } from '@/lib/messages'
import { useAuthStore } from '@/stores/authStore'

const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})

export interface UseOrderStatusOptions {
  pollWhilePending?: boolean
  pollIntervalMs?: number
  maxPollAttempts?: number
}

export function useOrderStatus(
  code: string,
  {
    pollWhilePending = false,
    pollIntervalMs = 2000,
    maxPollAttempts = 5,
  }: UseOrderStatusOptions = {},
) {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const useFallbackMock = !contextClient || isMockApiEnabled()

  const accessToken = useAuthStore((state) => state.accessToken)
  const [authExpired, setAuthExpired] = useState<{
    code: string
    blockedToken: string | null
  } | null>(null)
  const [attemptState, setAttemptState] = useState<{ code: string; count: number }>({
    code,
    count: 0,
  })
  const attemptsRef = useRef<{ code: string; count: number }>({ code, count: 0 })

  const queryKey = useMemo(
    () => ['orders', 'status', code, accessToken ?? 'anon'] as const,
    [code, accessToken],
  )

  const authBlocked = Boolean(
    authExpired &&
      authExpired.code === code &&
      (!accessToken || accessToken === authExpired.blockedToken),
  )

  const attempts = attemptState.code === code ? attemptState.count : 0

  const query = useQuery<OrderPaymentStatusView>(
    {
      queryKey,
      enabled: Boolean(code) && !useFallbackMock && !authBlocked,
      retry: false,
      staleTime: 0,
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const nextCount =
          attemptsRef.current.code === code ? attemptsRef.current.count + 1 : 1
        attemptsRef.current = { code, count: nextCount }
        setAttemptState({ code, count: nextCount })
        try {
          return await fetchOrderStatus(code, signal)
        } catch (error) {
          if (isUnauthorizedError(error)) {
            setAuthExpired({ code, blockedToken: accessToken })
          }
          throw error
        }
      },
      refetchInterval: (currentQuery) => {
        if (!pollWhilePending || useFallbackMock || authBlocked) return false
        if (currentQuery.state.status === 'error') return false
        const currentAttempts =
          attemptsRef.current.code === code ? attemptsRef.current.count : 0
        if (
          currentQuery.state.data?.status === 'pending_payment' &&
          currentAttempts < maxPollAttempts
        ) {
          return pollIntervalMs
        }
        return false
      },
    },
    queryClient,
  )

  const recheck = useCallback(() => {
    attemptsRef.current = { code, count: 0 }
    setAttemptState({ code, count: 0 })
    setAuthExpired(null)
    if (!useFallbackMock && code) {
      void query.refetch()
    }
  }, [code, query, useFallbackMock])

  const markAuthRequired = useCallback(() => {
    setAuthExpired({ code, blockedToken: accessToken })
  }, [accessToken, code])

  const setOrderData = useCallback(
    (updated: OrderPaymentStatusView) => {
      queryClient.setQueryData(queryKey, updated)
    },
    [queryClient, queryKey],
  )

  const order = useFallbackMock
    ? code
      ? getMockOrderStatus(code)
      : null
    : (query.data ?? null)

  const isAuthRequired =
    !useFallbackMock && (authBlocked || isUnauthorizedError(query.error))

  const isPollingPending =
    !useFallbackMock &&
    pollWhilePending &&
    !query.isError &&
    !isAuthRequired &&
    order?.status === 'pending_payment' &&
    attempts < maxPollAttempts

  const isLoading =
    !useFallbackMock &&
    Boolean(code) &&
    !isAuthRequired &&
    (query.isPending || isPollingPending)

  const isError = !useFallbackMock && !isAuthRequired && query.isError

  return {
    order,
    isLoading,
    isAuthRequired,
    isError,
    recheck,
    markAuthRequired,
    setOrderData,
  }
}

export function useCancelOrder(
  code: string,
  {
    onSuccess,
    onAuthRequired,
  }: {
    onSuccess?: (updated: OrderPaymentStatusView) => void
    onAuthRequired?: () => void
  } = {},
) {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const [cancelErrorState, setCancelErrorState] = useState<{
    code: string
    message: string
  } | null>(null)

  const mutation = useMutation<OrderPaymentStatusView, unknown, void>(
    {
      mutationFn: async () => {
        setCancelErrorState(null)
        return cancelPendingOrder(code)
      },
      onSuccess: (updated) => {
        setCancelErrorState(null)
        onSuccess?.(updated)
      },
      onError: async (error) => {
        const status = getApiErrorStatus(error)
        if (status === 401) {
          onAuthRequired?.()
          return
        }

        if (status === 409) {
          try {
            const latest = await fetchOrderStatus(code)
            onSuccess?.(latest)
            setCancelErrorState(null)
            return
          } catch {
            // Fall through to show generic cancel error
          }
        } else {
          // Refetch authoritative state in case server committed cancel before connection dropped
          void queryClient.invalidateQueries({ queryKey: ['orders', 'status', code] })
        }

        setCancelErrorState({ code, message: messages.stripeCancelError })
      },
    },
    queryClient,
  )

  return {
    cancelOrder: () => {
      if (!code || mutation.isPending) return
      mutation.mutate()
    },
    isCancelling: mutation.isPending,
    cancelError: cancelErrorState?.code === code ? cancelErrorState.message : null,
  }
}
