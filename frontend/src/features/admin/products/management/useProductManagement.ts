import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'

import { isMockApiEnabled } from '@/api/dataMode'

import {
  createAdminVariant,
  deleteAdminProduct,
  deleteAdminVariant,
  getAdminProduct,
  listAdminBrands,
  listAdminCategories,
  replaceAdminProductImages,
  setAdminProductStatus,
  updateAdminProduct,
  updateAdminVariant,
  uploadAdminImage,
} from '../api'
import type { ProductCreateData } from '../create/productCreate'
import {
  moveProductImage,
  orderedProductImages,
  type ImageDirection,
} from '../images/productImage'
import type { AdminProductDetail } from '../types'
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

async function resolveCurrentProduct(
  client: QueryClient,
  productId: string,
): Promise<AdminProductDetail | null> {
  const cached = client.getQueryData<AdminProductDetail | null>([
    'admin',
    'products',
    'detail',
    productId,
  ])
  if (cached) return cached
  return getAdminProduct(productId)
}

async function applyApiOperation(
  operation: ProductOperation,
  client: QueryClient,
): Promise<void> {
  switch (operation.kind) {
    case 'update':
      await updateAdminProduct(operation.productId, operation.data)
      break
    case 'status':
      await setAdminProductStatus(operation.productId, operation.active)
      break
    case 'delete':
      await deleteAdminProduct(operation.productId)
      break
    case 'saveVariant': {
      if (operation.variantId) {
        const detail = await resolveCurrentProduct(client, operation.productId)
        const previousStock = detail?.variants.find((v) => v.id === operation.variantId)?.stock
        await updateAdminVariant(operation.variantId, operation.data, previousStock)
      } else {
        await createAdminVariant(operation.productId, operation.data)
      }
      break
    }
    case 'deleteVariant':
      await deleteAdminVariant(operation.variantId)
      break
    case 'uploadImage': {
      const detail = await resolveCurrentProduct(client, operation.productId)
      const currentImages = orderedProductImages(detail?.images ?? [])
      const uploadedUrl = await uploadAdminImage(operation.file)
      await replaceAdminProductImages(operation.productId, [
        ...currentImages.map((image) => ({ id: image.id, variant_id: image.variant_id })),
        { url: uploadedUrl, variant_id: operation.variantId },
      ])
      break
    }
    case 'moveImage': {
      const detail = await resolveCurrentProduct(client, operation.productId)
      const reordered = moveProductImage(detail?.images ?? [], operation.imageId, operation.direction)
      await replaceAdminProductImages(
        operation.productId,
        reordered.map((image) => ({ id: image.id, variant_id: image.variant_id })),
      )
      break
    }
    case 'assignImage': {
      const detail = await resolveCurrentProduct(client, operation.productId)
      const updated = orderedProductImages(detail?.images ?? []).map((image) => ({
        id: image.id,
        variant_id: image.id === operation.imageId ? operation.variantId : image.variant_id,
      }))
      await replaceAdminProductImages(operation.productId, updated)
      break
    }
    case 'deleteImage': {
      const detail = await resolveCurrentProduct(client, operation.productId)
      const remaining = orderedProductImages(detail?.images ?? [])
        .filter((image) => image.id !== operation.imageId)
        .map((image) => ({ id: image.id, variant_id: image.variant_id }))
      await replaceAdminProductImages(operation.productId, remaining)
      break
    }
  }
}

export function useProductManagement(productId?: string) {
  const client = useQueryClient()
  const isDemo = import.meta.env.DEV && isMockApiEnabled()
  const product = useQuery({
    queryKey: ['admin', 'products', 'detail', productId],
    queryFn: productId
      ? async () => {
          if (import.meta.env.DEV && isDemo) {
            return (await import('../mock')).getMockAdminProduct(productId)
          }
          return getAdminProduct(productId)
        }
      : skipToken,
  })
  const categories = useQuery({
    queryKey: ['admin', 'products', 'categories'],
    queryFn: async () => {
      if (import.meta.env.DEV && isDemo) {
        return (await import('../mock')).mockProductCategories
      }
      return listAdminCategories()
    },
    enabled: Boolean(productId),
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
    enabled: Boolean(productId),
    staleTime: Infinity,
  })
  const mutation = useMutation({
    mutationFn: async (operation: ProductOperation) => {
      if (import.meta.env.DEV && isDemo) {
        return applyMockOperation(operation)
      }
      return applyApiOperation(operation, client)
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['admin', 'products'] })
    },
  })

  return {
    product,
    mutate: mutation.mutateAsync,
    source: isDemo ? ('demo' as const) : ('api' as const),
    categories: categories.data ?? [],
    brands: brands.data ?? [],
    isLoadingOptions: Boolean(productId) && (categories.isPending || brands.isPending),
    isOptionsError: Boolean(productId) && (categories.isError || brands.isError),
    isFetchingOptions: Boolean(productId) && (categories.isFetching || brands.isFetching),
    refetchOptions: async () => {
      await Promise.all([categories.refetch(), brands.refetch()])
    },
  }
}

