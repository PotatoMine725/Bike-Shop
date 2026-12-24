import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query'
import { useCallback, useContext } from 'react'

import { isMockApiEnabled } from '@/api/dataMode'
import { fetchCategories, fetchFeaturedProducts } from '@/features/catalog/api'
import { mockCategoryTree, mockFeaturedProducts } from '@/features/catalog/mockCatalog'
import type { CategoryNode, ProductListItem } from '@/features/catalog/types'
import { messages } from '@/lib/messages'

export interface HomeCatalogState {
  status: 'loading' | 'success' | 'error'
  categories: CategoryNode[]
  products: ProductListItem[]
  errorMessage: string | null
  retry: () => void
}

const FALLBACK_QUERY_CLIENT = new QueryClient()

/**
 * Picks up to 4 cards for the home category grid from the category tree:
 * prefers up to 3 bike subcategories (`xe-dap.children`) plus the `phu-kien` root,
 * falling back to available leaf/root nodes so the grid works with any seed.
 */
export function extractFeaturedCategories(tree: CategoryNode[]): CategoryNode[] {
  const bikesRoot = tree.find((node) => node.slug === 'xe-dap')
  const accessoriesRoot = tree.find((node) => node.slug === 'phu-kien')

  const picked: CategoryNode[] = []
  if (bikesRoot && bikesRoot.children.length > 0) {
    picked.push(...bikesRoot.children.slice(0, 3))
  }
  if (accessoriesRoot) {
    picked.push(accessoriesRoot)
  }

  if (picked.length > 0) {
    return picked.slice(0, 4)
  }

  const flattened: CategoryNode[] = []
  for (const node of tree) {
    if (node.children.length > 0) {
      flattened.push(...node.children)
    } else {
      flattened.push(node)
    }
  }
  return flattened.slice(0, 4)
}

export function useHomeCatalog(): HomeCatalogState {
  const contextClient = useContext(QueryClientContext)
  const useMock = !contextClient || isMockApiEnabled()
  const activeClient = contextClient ?? FALLBACK_QUERY_CLIENT

  const categoriesQuery = useQuery(
    {
      queryKey: ['catalog', 'categories'],
      queryFn: ({ signal }) => fetchCategories(signal),
      enabled: !useMock,
    },
    activeClient,
  )

  const productsQuery = useQuery(
    {
      queryKey: ['catalog', 'featured-products', 6],
      queryFn: ({ signal }) => fetchFeaturedProducts(6, signal),
      enabled: !useMock,
    },
    activeClient,
  )

  const refetchCategories = categoriesQuery.refetch
  const refetchProducts = productsQuery.refetch

  const retry = useCallback(() => {
    void refetchCategories()
    void refetchProducts()
  }, [refetchCategories, refetchProducts])

  if (useMock) {
    return {
      status: 'success',
      categories: extractFeaturedCategories(mockCategoryTree),
      products: mockFeaturedProducts,
      errorMessage: null,
      retry,
    }
  }

  const categories = categoriesQuery.data ? extractFeaturedCategories(categoriesQuery.data) : []

  if (productsQuery.isPending) {
    return {
      status: 'loading',
      categories,
      products: [],
      errorMessage: null,
      retry,
    }
  }

  if (productsQuery.isError) {
    const errorMessage =
      productsQuery.error instanceof Error && productsQuery.error.message
        ? productsQuery.error.message
        : messages.homeLoadError
    return {
      status: 'error',
      categories,
      products: [],
      errorMessage,
      retry,
    }
  }

  return {
    status: 'success',
    categories,
    products: productsQuery.data.items,
    errorMessage: null,
    retry,
  }
}
