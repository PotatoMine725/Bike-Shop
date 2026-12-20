import { skipToken, useQuery } from '@tanstack/react-query'

import { getMockAdminProducts, mockProductCategories } from './mock'
import type { AdminProductQuery } from './types'

export function useAdminProducts(query: AdminProductQuery) {
  const isDemo = import.meta.env.DEV
  const result = useQuery({
    queryKey: ['admin', 'products', query],
    queryFn: isDemo ? () => getMockAdminProducts(query) : skipToken,
  })

  return {
    ...result,
    source: isDemo ? ('demo' as const) : ('unavailable' as const),
    categories: isDemo ? mockProductCategories : [],
  }
}
