import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { demoAdminId, getMockAdminUsers, updateMockAdminUser } from './mock'
import type { AdminUserPatch, AdminUserQuery } from './types'

export const adminUserListKey = (query: AdminUserQuery) => ['admin', 'users', query] as const

export function useAdminUsers(query: AdminUserQuery) {
  const isDemo = import.meta.env.DEV
  const result = useQuery({
    queryKey: adminUserListKey(query),
    queryFn: isDemo ? () => getMockAdminUsers(query) : skipToken,
  })
  return {
    ...result,
    source: isDemo ? ('demo' as const) : ('unavailable' as const),
    currentAdminId: isDemo ? demoAdminId : undefined,
  }
}

export function useAdminUserActions() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: import.meta.env.DEV
      ? ({ id, patch }: { id: string; patch: AdminUserPatch }) => updateMockAdminUser(id, patch)
      : undefined,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
  })
}
