import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { isMockApiEnabled } from '@/api/dataMode'

import { listAdminCategories, listAdminProducts } from './api'
import type { AdminProductQuery } from './types'

export function useAdminProducts(query: AdminProductQuery) {
  const isDemo = import.meta.env.DEV && isMockApiEnabled()
  const result = useQuery({
    queryKey: ['admin', 'products', query],
    queryFn: async () => {
      if (import.meta.env.DEV && isDemo) {
        return (await import('./mock')).getMockAdminProducts(query)
      }
      return listAdminProducts(query)
    },
    placeholderData: keepPreviousData,
  })
  const categories = useQuery({
    queryKey: ['admin', 'products', 'categories'],
    queryFn: async () => {
      if (import.meta.env.DEV && isDemo) {
        return (await import('./mock')).mockProductCategories
      }
      return listAdminCategories()
    },
    staleTime: Infinity,
  })

  return {
    ...result,
    source: isDemo ? ('demo' as const) : ('api' as const),
    categories: categories.data ?? [],
  }
}
