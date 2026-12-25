import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query'

import type { AdminProductQuery } from './types'

export function useAdminProducts(query: AdminProductQuery) {
  const isDemo = import.meta.env.DEV
  const result = useQuery({
    queryKey: ['admin', 'products', query],
    queryFn: import.meta.env.DEV
      ? async () => (await import('./mock')).getMockAdminProducts(query)
      : skipToken,
    placeholderData: isDemo ? keepPreviousData : undefined,
  })
  const categories = useQuery({
    queryKey: ['admin', 'products', 'categories'],
    queryFn: import.meta.env.DEV
      ? async () => (await import('./mock')).mockProductCategories
      : skipToken,
    staleTime: Infinity,
  })

  return {
    ...result,
    source: isDemo ? ('demo' as const) : ('unavailable' as const),
    categories: isDemo ? (categories.data ?? []) : [],
  }
}
