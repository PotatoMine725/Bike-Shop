import {
  QueryClient,
  QueryClientContext,
  useMutation,
  useQuery,
} from '@tanstack/react-query'
import { useCallback, useContext, useMemo, useState } from 'react'

import { isMockApiEnabled } from '@/api/dataMode'
import {
  changeAccountPassword,
  fetchAccountProfile,
  getApiErrorStatus,
  isUnauthorizedError,
  logoutAccount,
  MOCK_ACCOUNT_PROFILE,
  type AccountProfile,
  type ChangePasswordPayload,
} from '@/features/account/accountApi'
import { clearStoredChatSession } from '@/features/chat/session'
import { messages } from '@/lib/messages'
import { useAuthStore } from '@/stores/authStore'

const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})

export function useAccountProfile() {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const useFallbackMock = !contextClient || isMockApiEnabled()

  const accessToken = useAuthStore((state) => state.accessToken)
  const [authExpiredToken, setAuthExpiredToken] = useState<string | null | undefined>(undefined)

  const authBlocked =
    authExpiredToken !== undefined && (!accessToken || accessToken === authExpiredToken)

  const queryKey = useMemo(
    () => ['account', 'me', accessToken ? 'auth' : 'anon'] as const,
    [accessToken],
  )

  const query = useQuery<AccountProfile>(
    {
      queryKey,
      enabled: !useFallbackMock && !authBlocked,
      retry: false,
      queryFn: async ({ signal }) => {
        try {
          return await fetchAccountProfile(signal)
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

  const profile = useFallbackMock ? MOCK_ACCOUNT_PROFILE : (query.data ?? null)
  const isAuthRequired =
    !useFallbackMock && (authBlocked || isUnauthorizedError(query.error))

  return {
    profile,
    isLoading: !useFallbackMock && !isAuthRequired && query.isPending,
    isAuthRequired,
    isError: !useFallbackMock && !isAuthRequired && query.isError,
    retry,
    markAuthRequired,
  }
}

export function useChangePassword({
  onSuccess,
  onAuthRequired,
}: {
  onSuccess?: () => void
  onAuthRequired?: () => void
} = {}) {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  )

  const mutation = useMutation<void, unknown, ChangePasswordPayload>(
    {
      mutationFn: async (payload) => {
        setFeedback(null)
        await changeAccountPassword(payload)
      },
      onSuccess: () => {
        setFeedback({ kind: 'success', message: messages.accountPasswordSuccess })
        onSuccess?.()
      },
      onError: (error) => {
        const status = getApiErrorStatus(error)
        if (status === 401) {
          onAuthRequired?.()
          return
        }
        setFeedback({
          kind: 'error',
          message:
            status === 400
              ? messages.accountPasswordInvalidError
              : messages.accountPasswordGenericError,
        })
      },
    },
    queryClient,
  )

  return {
    submitPasswordChange: (payload: ChangePasswordPayload) => {
      if (mutation.isPending) return
      mutation.mutate(payload)
    },
    isSubmitting: mutation.isPending,
    feedback,
    setValidationError: (message: string) => setFeedback({ kind: 'error', message }),
    clearFeedback: () => setFeedback(null),
  }
}

export function useAccountLogout(onLoggedOut: () => void) {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const clearSession = useAuthStore((state) => state.clearSession)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  const mutation = useMutation<void, unknown, void>(
    {
      mutationFn: async () => {
        setLogoutError(null)
        await logoutAccount()
      },
      onSuccess: () => {
        clearSession()
        clearStoredChatSession()
        queryClient.removeQueries({ queryKey: ['account'] })
        onLoggedOut()
      },
      onError: (error) => {
        if (isUnauthorizedError(error)) {
          clearSession()
          clearStoredChatSession()
          queryClient.removeQueries({ queryKey: ['account'] })
          onLoggedOut()
          return
        }
        setLogoutError(messages.logoutFailure)
      },
    },
    queryClient,
  )

  return {
    logout: () => {
      if (mutation.isPending) return
      mutation.mutate()
    },
    isLoggingOut: mutation.isPending,
    logoutError,
  }
}
