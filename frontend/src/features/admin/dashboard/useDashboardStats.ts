import { skipToken, useQuery } from '@tanstack/react-query'

import { getMockDashboardStats } from './mock'
import type { DateRange } from './types'

export function useDashboardStats(range: DateRange) {
  const source = import.meta.env.DEV ? 'demo' : 'unavailable'
  const query = useQuery({
    queryKey: ['admin', 'stats', source, range.from, range.to],
    queryFn: source === 'demo' ? () => getMockDashboardStats(range) : skipToken,
  })

  return { ...query, source }
}
