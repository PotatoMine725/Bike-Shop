import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { isMockApiEnabled } from '@/api/dataMode'

import { getAdminDashboardStats } from './api'
import type { DateRange } from './types'

export function useDashboardStats(range: DateRange) {
  const isDemo = import.meta.env.DEV && isMockApiEnabled()
  const source = isDemo ? ('demo' as const) : ('api' as const)
  const query = useQuery({
    queryKey: ['admin', 'stats', source, range.from, range.to],
    queryFn: async () => {
      if (import.meta.env.DEV && isDemo) {
        return (await import('./mock')).getMockDashboardStats(range)
      }
      return getAdminDashboardStats(range)
    },
    placeholderData: keepPreviousData,
  })

  return { ...query, source }
}
