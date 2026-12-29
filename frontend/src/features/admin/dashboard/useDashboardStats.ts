import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query'

import type { DateRange } from './types'

export function useDashboardStats(range: DateRange) {
  const isDemo = import.meta.env.DEV
  const source = isDemo ? ('demo' as const) : ('unavailable' as const)
  const query = useQuery({
    queryKey: ['admin', 'stats', source, range.from, range.to],
    queryFn: import.meta.env.DEV
      ? async () => (await import('./mock')).getMockDashboardStats(range)
      : skipToken,
    placeholderData: isDemo ? keepPreviousData : undefined,
  })

  return { ...query, source }
}
