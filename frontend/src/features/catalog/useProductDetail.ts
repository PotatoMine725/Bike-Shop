import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query'
import { useCallback, useContext } from 'react'

import { ApiError } from '@/api/client'
import { isMockApiEnabled } from '@/api/dataMode'
import {
  fetchProductDetail,
  getMockProductDetail,
  type ProductDetailData,
} from '@/features/catalog/productDetailData'
import { messages } from '@/lib/messages'

export interface ProductDetailState {
  status: 'loading' | 'success' | 'not_found' | 'error'
  product: ProductDetailData | null
  errorMessage: string | null
  retry: () => void
}

const FALLBACK_QUERY_CLIENT = new QueryClient()

export function useProductDetail(slug: string | undefined): ProductDetailState {
  const contextClient = useContext(QueryClientContext)
  const useMock = !contextClient || isMockApiEnabled()
  const activeClient = contextClient ?? FALLBACK_QUERY_CLIENT

  const detailQuery = useQuery(
    {
      queryKey: ['catalog', 'product', slug ?? ''],
      queryFn: ({ signal }) => fetchProductDetail(slug!, signal),
      enabled: !useMock && Boolean(slug),
    },
    activeClient,
  )

  const refetch = detailQuery.refetch
  const retry = useCallback(() => {
    void refetch()
  }, [refetch])

  if (useMock) {
    const mockProduct = slug ? getMockProductDetail(slug) : null
    if (!mockProduct) {
      return { status: 'not_found', product: null, errorMessage: null, retry }
    }
    return { status: 'success', product: mockProduct, errorMessage: null, retry }
  }

  if (!slug) {
    return { status: 'not_found', product: null, errorMessage: null, retry }
  }

  if (detailQuery.isPending) {
    return { status: 'loading', product: null, errorMessage: null, retry }
  }

  if (detailQuery.isError) {
    if (detailQuery.error instanceof ApiError && detailQuery.error.status === 404) {
      return { status: 'not_found', product: null, errorMessage: null, retry }
    }
    const errorMessage =
      detailQuery.error instanceof Error && detailQuery.error.message
        ? detailQuery.error.message
        : messages.productDetailLoadError
    return { status: 'error', product: null, errorMessage, retry }
  }

  return { status: 'success', product: detailQuery.data, errorMessage: null, retry }
}
