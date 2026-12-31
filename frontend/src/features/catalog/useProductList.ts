import { keepPreviousData, QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query'
import { useCallback, useContext, useMemo } from 'react'

import { isMockApiEnabled } from '@/api/dataMode'
import {
  fetchCatalogBrands,
  fetchCatalogCategories,
  fetchProductPage,
  filterMockProducts,
  flattenCategories,
  MOCK_BRANDS,
  MOCK_CATEGORIES,
  type CatalogBrand,
  type CatalogProduct,
  type FlatCategoryOption,
  type ProductFilters,
  type ProductSort,
} from '@/features/catalog/catalogData'
import { messages } from '@/lib/messages'

export const DEFAULT_PAGE_SIZE = 6

const FALLBACK_QUERY_CLIENT = new QueryClient()

export interface ProductListState {
  status: 'loading' | 'success' | 'invalid_range' | 'error'
  isUpdating?: boolean
  items: CatalogProduct[]
  total: number
  page: number
  pageSize: number
  categories: FlatCategoryOption[]
  brands: CatalogBrand[]
  errorMessage: string | null
  retry: () => void
}

function parseNonNegativeInt(raw: string | null): number | null {
  if (!raw || raw.trim() === '') return null
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) return null
  return Math.floor(value)
}

function parseSort(raw: string | null): ProductSort {
  if (raw === 'price_asc' || raw === 'price_desc' || raw === 'newest') return raw
  return 'newest'
}

export function parseProductFilters(searchParams: URLSearchParams): ProductFilters {
  const rawPage = Number(searchParams.get('page'))
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1

  return {
    q: searchParams.get('q') ?? '',
    category: searchParams.get('category') ?? '',
    brand: searchParams.get('brand') ?? '',
    min_price: parseNonNegativeInt(searchParams.get('min_price')),
    max_price: parseNonNegativeInt(searchParams.get('max_price')),
    frame_size: searchParams.get('frame_size') ?? '',
    sort: parseSort(searchParams.get('sort')),
    page,
    page_size: DEFAULT_PAGE_SIZE,
  }
}

export function buildFilterSearchParams(filters: ProductFilters): URLSearchParams {
  const params = new URLSearchParams()
  if (filters.q.trim()) params.set('q', filters.q.trim())
  if (filters.category) params.set('category', filters.category)
  if (filters.brand) params.set('brand', filters.brand)
  if (filters.min_price !== null) params.set('min_price', String(filters.min_price))
  if (filters.max_price !== null) params.set('max_price', String(filters.max_price))
  if (filters.frame_size) params.set('frame_size', filters.frame_size)
  if (filters.sort !== 'newest') params.set('sort', filters.sort)
  if (filters.page > 1) params.set('page', String(filters.page))
  return params
}

export function useProductList(filters: ProductFilters, filterKey: string): ProductListState {
  const contextClient = useContext(QueryClientContext)
  const useMock = !contextClient || isMockApiEnabled()
  const activeClient = contextClient ?? FALLBACK_QUERY_CLIENT

  const invalidPriceRange =
    filters.min_price !== null &&
    filters.max_price !== null &&
    filters.min_price > filters.max_price

  const categoriesQuery = useQuery(
    {
      queryKey: ['catalog', 'categories'],
      queryFn: ({ signal }) => fetchCatalogCategories(signal),
      enabled: !useMock,
    },
    activeClient,
  )

  const brandsQuery = useQuery(
    {
      queryKey: ['catalog', 'brands'],
      queryFn: ({ signal }) => fetchCatalogBrands(signal),
      enabled: !useMock,
    },
    activeClient,
  )

  const productsQuery = useQuery(
    {
      queryKey: ['catalog', 'products', filterKey],
      queryFn: ({ signal }) => fetchProductPage(filters, signal),
      placeholderData: keepPreviousData,
      enabled: !useMock && !invalidPriceRange,
    },
    activeClient,
  )

  const refetchProducts = productsQuery.refetch
  const refetchCategories = categoriesQuery.refetch
  const refetchBrands = brandsQuery.refetch

  const retry = useCallback(() => {
    void refetchProducts()
    void refetchCategories()
    void refetchBrands()
  }, [refetchProducts, refetchCategories, refetchBrands])

  const mockCategories = useMemo(() => flattenCategories(MOCK_CATEGORIES), [])
  const liveCategories = useMemo(
    () => (categoriesQuery.data ? flattenCategories(categoriesQuery.data) : []),
    [categoriesQuery.data],
  )

  const categories = useMock ? mockCategories : liveCategories
  const brands = useMock ? MOCK_BRANDS : (brandsQuery.data ?? [])

  if (invalidPriceRange) {
    return {
      status: 'invalid_range',
      items: [],
      total: 0,
      page: filters.page,
      pageSize: filters.page_size,
      categories,
      brands,
      errorMessage: messages.invalidPriceRange,
      retry,
    }
  }

  if (useMock) {
    const pageData = filterMockProducts(filters)
    return {
      status: 'success',
      items: pageData.items,
      total: pageData.total,
      page: pageData.page,
      pageSize: pageData.page_size,
      categories,
      brands,
      errorMessage: null,
      retry,
    }
  }

  if (productsQuery.isPending) {
    return {
      status: 'loading',
      items: [],
      total: 0,
      page: filters.page,
      pageSize: filters.page_size,
      categories,
      brands,
      errorMessage: null,
      retry,
    }
  }

  if (productsQuery.isError) {
    const errorMessage =
      productsQuery.error instanceof Error && productsQuery.error.message
        ? productsQuery.error.message
        : messages.catalogLoadError
    return {
      status: 'error',
      items: [],
      total: 0,
      page: filters.page,
      pageSize: filters.page_size,
      categories,
      brands,
      errorMessage,
      retry,
    }
  }

  return {
    status: 'success',
    isUpdating: productsQuery.isPlaceholderData,
    items: productsQuery.data.items,
    total: productsQuery.data.total,
    page: productsQuery.data.page,
    pageSize: productsQuery.data.page_size,
    categories,
    brands,
    errorMessage: null,
    retry,
  }
}
