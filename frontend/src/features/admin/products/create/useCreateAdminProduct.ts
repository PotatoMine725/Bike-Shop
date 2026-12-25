import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { ProductCreateData } from './productCreate'

export function useCreateAdminProduct() {
  const client = useQueryClient()
  const isDemo = import.meta.env.DEV
  const categories = useQuery({
    queryKey: ['admin', 'products', 'categories'],
    queryFn: import.meta.env.DEV
      ? async () => (await import('../mock')).mockProductCategories
      : skipToken,
    staleTime: Infinity,
  })
  const brands = useQuery({
    queryKey: ['admin', 'products', 'brands'],
    queryFn: import.meta.env.DEV
      ? async () => (await import('../mock')).mockProductBrands
      : skipToken,
    staleTime: Infinity,
  })
  const mutation = useMutation({
    mutationFn: import.meta.env.DEV
      ? async (data: ProductCreateData) => (await import('../mock')).createMockAdminProduct(data)
      : undefined,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['admin', 'products'] })
    },
  })

  return {
    ...mutation,
    source: isDemo ? ('demo' as const) : ('unavailable' as const),
    categories: isDemo ? (categories.data ?? []) : [],
    brands: isDemo ? (brands.data ?? []) : [],
    isLoadingOptions: isDemo && (categories.isPending || brands.isPending),
    isOptionsError: isDemo && (categories.isError || brands.isError),
    isFetchingOptions: isDemo && (categories.isFetching || brands.isFetching),
    refetchOptions: async () => {
      await Promise.all([categories.refetch(), brands.refetch()])
    },
  }
}

