import { skipToken, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { ApiError } from '@/api/client'
import { fetchCurrentUser, type CurrentUser } from '@/features/auth/api'
import { clearAccessToken } from '@/features/auth/session'
import { useAuthStore } from '@/stores/authStore'

export type AdminAuthState =
  | { status: 'unauthenticated' }
  | { status: 'session_expired' }
  | { status: 'checking' }
  | { status: 'error'; isFetching: boolean; refetch: () => Promise<unknown> }
  | { status: 'forbidden'; user: CurrentUser }
  | { status: 'authorized'; user: CurrentUser }

export function useAdminAuth(): AdminAuthState {
  const accessToken = useAuthStore((state) => state.accessToken)
  const setUser = useAuthStore((state) => state.setUser)
  const [expiredToken, setExpiredToken] = useState<string | null>(null)
  const [sessionExpired, setSessionExpired] = useState(false)

  if (accessToken && accessToken !== expiredToken && sessionExpired) {
    setSessionExpired(false)
    setExpiredToken(null)
  }

  const query = useQuery({
    queryKey: ['auth', 'me', accessToken],
    queryFn: accessToken
      ? async () => {
          try {
            return await fetchCurrentUser()
          } catch (error) {
            if (error instanceof ApiError && error.status === 401) {
              setExpiredToken(accessToken)
              setSessionExpired(true)
            }
            throw error
          }
        }
      : skipToken,
    retry: false,
    staleTime: 60_000,
  })

  useEffect(() => {
    if (sessionExpired) {
      clearAccessToken()
    }
  }, [sessionExpired])

  useEffect(() => {
    if (query.data) {
      setUser(query.data)
    }
  }, [query.data, setUser])

  if (sessionExpired) {
    return { status: 'session_expired' }
  }
  if (!accessToken) {
    return { status: 'unauthenticated' }
  }
  if (query.isPending) {
    return { status: 'checking' }
  }
  if (query.isError) {
    return {
      status: 'error',
      isFetching: query.isFetching,
      refetch: () => query.refetch(),
    }
  }
  if (!query.data.roles.includes('admin')) {
    return { status: 'forbidden', user: query.data }
  }
  return { status: 'authorized', user: query.data }
}
