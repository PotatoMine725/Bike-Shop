import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/stores/authStore'
import { listAdminUsers, updateAdminUser } from './api'
import { demoAdminId, getMockAdminUsers, updateMockAdminUser } from './mock'
import type { AdminUserPatch, AdminUserQuery } from './types'

export const adminUserListKey = (query: AdminUserQuery) => ['admin', 'users', query] as const

export function useAdminUsers(query: AdminUserQuery) {
  const isDemo = import.meta.env.VITE_USE_MOCK_API === 'true'
  const currentUserId = useAuthStore((state) => state.user?.id)
  const result = useQuery({
    queryKey: adminUserListKey(query),
    queryFn: () => (isDemo ? getMockAdminUsers(query) : listAdminUsers(query)),
  })
  return {
    ...result,
    source: isDemo ? ('demo' as const) : ('api' as const),
    currentAdminId: isDemo ? demoAdminId : currentUserId,
  }
}

export function useAdminUserActions() {
  const isDemo = import.meta.env.VITE_USE_MOCK_API === 'true'
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: AdminUserPatch }) =>
      isDemo ? updateMockAdminUser(id, patch) : updateAdminUser(id, patch),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
  })
}
