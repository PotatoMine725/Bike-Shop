import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { isMockApiEnabled } from '@/api/dataMode'

import { createAdminProduct, listAdminBrands, listAdminCategories } from '../api'
import type { ProductCreateData } from './productCreate'

export function useCreateAdminProduct() {
  const client = useQueryClient()
  const isDemo = import.meta.env.DEV && isMockApiEnabled()
  const categories = useQuery({
    queryKey: ['admin', 'products', 'categories'],
    queryFn: async () => {
      if (import.meta.env.DEV && isDemo) {
        return (await import('../mock')).mockProductCategories
      }
      return listAdminCategories()
    },
    staleTime: Infinity,
  })
  const brands = useQuery({
    queryKey: ['admin', 'products', 'brands'],
    queryFn: async () => {
      if (import.meta.env.DEV && isDemo) {
        return (await import('../mock')).mockProductBrands
      }
      return listAdminBrands()
    },
    staleTime: Infinity,
  })
  const mutation = useMutation({
    mutationFn: async (data: ProductCreateData) => {
      if (import.meta.env.DEV && isDemo) {
        return (await import('../mock')).createMockAdminProduct(data)
      }
      return createAdminProduct(data)
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['admin', 'products'] })
    },
  })

  return {
    ...mutation,
    source: isDemo ? ('demo' as const) : ('api' as const),
    categories: categories.data ?? [],
    brands: brands.data ?? [],
    isLoadingOptions: categories.isPending || brands.isPending,
    isOptionsError: categories.isError || brands.isError,
    isFetchingOptions: categories.isFetching || brands.isFetching,
    refetchOptions: async () => {
      await Promise.all([categories.refetch(), brands.refetch()])
    },
  }
}

