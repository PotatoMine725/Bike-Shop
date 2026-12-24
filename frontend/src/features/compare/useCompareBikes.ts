import {
  QueryClient,
  QueryClientContext,
  useQueries,
  useQuery,
} from '@tanstack/react-query'
import { useContext } from 'react'

import { isMockApiEnabled } from '@/api/dataMode'
import {
  fetchComparableCatalog,
  fetchComparableProduct,
  MOCK_COMPARABLE_PRODUCTS,
  type ComparableProductDetail,
  type ComparableProductSummary,
} from '@/features/compare/compareApi'

const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false } },
})

export function useComparableCatalog() {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const useFallbackMock = !contextClient || isMockApiEnabled()

  const query = useQuery<ComparableProductSummary[]>(
    {
      queryKey: ['compare', 'catalog'],
      enabled: !useFallbackMock,
      retry: false,
      queryFn: ({ signal }) => fetchComparableCatalog(signal),
    },
    queryClient,
  )

  return {
    catalog: useFallbackMock ? MOCK_COMPARABLE_PRODUCTS : (query.data ?? []),
    isLoading: !useFallbackMock && query.isPending,
    isError: !useFallbackMock && query.isError,
    retry: () => {
      if (!useFallbackMock) {
        void query.refetch()
      }
    },
  }
}

export function useComparedProducts(slugs: string[]) {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const useFallbackMock = !contextClient || isMockApiEnabled()

  const queries = useQueries(
    {
      queries: slugs.map((slug) => ({
        queryKey: ['compare', 'detail', slug] as const,
        enabled: !useFallbackMock && Boolean(slug),
        retry: false,
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchComparableProduct(slug, signal),
      })),
    },
    queryClient,
  )

  if (useFallbackMock) {
    const products = slugs
      .map((slug) => MOCK_COMPARABLE_PRODUCTS.find((item) => item.slug === slug))
      .filter((item): item is ComparableProductDetail => Boolean(item))
    return {
      products,
      isLoading: false,
      isError: false,
      retry: () => {},
    }
  }

  const products = queries
    .map((query) => query.data)
    .filter((item): item is ComparableProductDetail => Boolean(item))

  return {
    products,
    isLoading: queries.some((query) => query.isPending),
    isError: queries.some((query) => query.isError),
    retry: () => {
      for (const query of queries) {
        if (query.isError) {
          void query.refetch()
        }
      }
    },
  }
}
