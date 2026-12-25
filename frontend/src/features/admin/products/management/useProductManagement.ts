import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { ProductCreateData } from '../create/productCreate'
import type { ImageDirection } from '../images/productImage'
import type { VariantData } from '../variants/variant'

export type ProductOperation = { productId: string } & (
  | { kind: 'update'; data: ProductCreateData }
  | { kind: 'status'; active: boolean }
  | { kind: 'delete' }
  | { kind: 'saveVariant'; data: VariantData; variantId?: string }
  | { kind: 'deleteVariant'; variantId: string }
  | { kind: 'uploadImage'; file: File; variantId: string | null }
  | { kind: 'moveImage'; imageId: string; direction: ImageDirection }
  | { kind: 'assignImage'; imageId: string; variantId: string | null }
  | { kind: 'deleteImage'; imageId: string }
)

async function applyMockOperation(operation: ProductOperation): Promise<void> {
  const mock = await import('../mock')
  switch (operation.kind) {
    case 'update':
      await mock.updateMockAdminProduct(operation.productId, operation.data)
      break
    case 'status':
      await mock.setMockProductStatus(operation.productId, operation.active)
      break
    case 'delete':
      await mock.deleteMockAdminProduct(operation.productId)
      break
    case 'saveVariant':
      await mock.saveMockProductVariant(operation.productId, operation.data, operation.variantId)
      break
    case 'deleteVariant':
      await mock.deleteMockProductVariant(operation.productId, operation.variantId)
      break
    case 'uploadImage':
      await mock.addMockProductImage(operation.productId, operation.file, operation.variantId)
      break
    case 'moveImage':
      await mock.moveMockProductImage(operation.productId, operation.imageId, operation.direction)
      break
    case 'assignImage':
      await mock.assignMockProductImage(operation.productId, operation.imageId, operation.variantId)
      break
    case 'deleteImage':
      await mock.deleteMockProductImage(operation.productId, operation.imageId)
      break
  }
}

export function useProductManagement(productId?: string) {
  const client = useQueryClient()
  const isDemo = import.meta.env.DEV
  const product = useQuery({
    queryKey: ['admin', 'products', 'detail', productId],
    queryFn:
      import.meta.env.DEV && productId
        ? async () => (await import('../mock')).getMockAdminProduct(productId)
        : skipToken,
  })
  const categories = useQuery({
    queryKey: ['admin', 'products', 'categories'],
    queryFn: import.meta.env.DEV
      ? async () => (await import('../mock')).mockProductCategories
      : skipToken,
    enabled: Boolean(productId),
    staleTime: Infinity,
  })
  const brands = useQuery({
    queryKey: ['admin', 'products', 'brands'],
    queryFn: import.meta.env.DEV
      ? async () => (await import('../mock')).mockProductBrands
      : skipToken,
    enabled: Boolean(productId),
    staleTime: Infinity,
  })
  const mutation = useMutation({
    mutationFn: import.meta.env.DEV ? applyMockOperation : undefined,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['admin', 'products'] })
    },
  })

  return {
    product,
    mutate: mutation.mutateAsync,
    source: isDemo ? ('demo' as const) : ('unavailable' as const),
    categories: isDemo ? (categories.data ?? []) : [],
    brands: isDemo ? (brands.data ?? []) : [],
    isLoadingOptions: isDemo && Boolean(productId) && (categories.isPending || brands.isPending),
    isOptionsError: isDemo && Boolean(productId) && (categories.isError || brands.isError),
    isFetchingOptions: isDemo && Boolean(productId) && (categories.isFetching || brands.isFetching),
    refetchOptions: async () => {
      await Promise.all([categories.refetch(), brands.refetch()])
    },
  }
}

