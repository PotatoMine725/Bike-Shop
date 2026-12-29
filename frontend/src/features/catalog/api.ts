import { apiClient } from '@/api/client'
import type { CategoryNode, ProductPage } from '@/features/catalog/types'

export async function fetchCategories(signal?: AbortSignal): Promise<CategoryNode[]> {
  const response = await apiClient.get<CategoryNode[]>('/categories', { signal })
  return response.data
}

export async function fetchFeaturedProducts(
  pageSize = 6,
  signal?: AbortSignal,
): Promise<ProductPage> {
  const response = await apiClient.get<ProductPage>('/products', {
    params: { page: 1, page_size: pageSize, sort: 'newest' },
    signal,
  })
  return response.data
}
