import { ApiError, apiClient } from '@/api/client'

import { DuplicateProductSlugError, type ProductCreateData } from './create/productCreate'
import type { ProductImage } from './images/productImage'
import type {
  AdminProduct,
  AdminProductBrand,
  AdminProductCategory,
  AdminProductDetail,
  AdminProductQuery,
  AdminProductResult,
  AdminProductType,
} from './types'
import {
  DuplicateVariantSkuError,
  type ProductVariant,
  type VariantData,
} from './variants/variant'

interface RawAdminCategory {
  id: number
  name: string
  slug: string
  parent_id: number | null
  type: AdminProductType | null
}

interface RawBrand {
  id: number
  name: string
  slug: string
  logo_url: string | null
}

interface RawAdminProductListItem {
  id: number
  name: string
  slug: string
  type: AdminProductType
  category_id: number
  category_name: string
  brand_id: number
  brand_name: string
  min_price: number
  stock: number
  is_active: boolean
}

interface RawAdminProductListResponse {
  items: RawAdminProductListItem[]
  page: number
  page_size: number
  total: number
}

interface RawAdminVariant {
  id: number
  product_id: number
  sku: string
  attributes: VariantData['attributes'] | null
  price: number
  compare_at_price: number | null
  stock: number
  weight_g: number | null
}

interface RawAdminImage {
  id: number
  url: string
  variant_id: number | null
  sort_order: number
}

interface RawAdminProductDetail extends RawAdminProductListItem {
  description: string | null
  variants: RawAdminVariant[]
  images: RawAdminImage[]
}

export interface ProductImageReplaceItem {
  id?: string
  url?: string
  variant_id: string | null
}

function fileNameFromUrl(url: string): string {
  const cleanUrl = url.split('?')[0]?.split('#')[0] ?? ''
  const segment = cleanUrl.split('/').pop()
  return segment && segment.length > 0 ? segment : 'image'
}

function mapProductListItem(item: RawAdminProductListItem): AdminProduct {
  return {
    id: String(item.id),
    name: item.name,
    slug: item.slug,
    type: item.type,
    category_id: String(item.category_id),
    category_name: item.category_name,
    brand_name: item.brand_name,
    min_price: item.min_price,
    stock: item.stock,
    is_active: item.is_active,
  }
}

function mapVariant(variant: RawAdminVariant): ProductVariant {
  return {
    id: String(variant.id),
    product_id: String(variant.product_id),
    sku: variant.sku,
    attributes: variant.attributes ?? {},
    price: variant.price,
    compare_at_price: variant.compare_at_price,
    stock: variant.stock,
    weight_g: variant.weight_g,
  }
}

function mapImage(productId: string, image: RawAdminImage): ProductImage {
  return {
    id: String(image.id),
    product_id: productId,
    variant_id: image.variant_id == null ? null : String(image.variant_id),
    url: image.url,
    file_name: fileNameFromUrl(image.url),
    sort_order: image.sort_order,
  }
}

function mapProductDetail(raw: RawAdminProductDetail): AdminProductDetail {
  const productId = String(raw.id)
  return {
    ...mapProductListItem(raw),
    brand_id: String(raw.brand_id),
    description: raw.description ?? '',
    variants: (raw.variants ?? []).map(mapVariant),
    images: (raw.images ?? []).map((image) => mapImage(productId, image)),
  }
}

export async function listAdminCategories(): Promise<AdminProductCategory[]> {
  const { data } = await apiClient.get<RawAdminCategory[]>('/admin/categories')
  return data.map((category) => ({
    id: String(category.id),
    name: category.name,
    type: category.type ?? 'bike',
  }))
}

export async function listAdminBrands(): Promise<AdminProductBrand[]> {
  const { data } = await apiClient.get<RawBrand[]>('/brands')
  return data.map((brand) => ({
    id: String(brand.id),
    name: brand.name,
  }))
}

export async function listAdminProducts(query: AdminProductQuery): Promise<AdminProductResult> {
  const params: Record<string, string | number | boolean> = {
    page: query.page,
    page_size: query.size,
  }
  const trimmedQ = query.q.trim()
  if (trimmedQ) params.q = trimmedQ
  if (query.type) params.type = query.type
  if (query.category_id) params.category_id = Number(query.category_id)
  if (query.status === 'active') params.is_active = true
  else if (query.status === 'inactive') params.is_active = false

  const { data } = await apiClient.get<RawAdminProductListResponse>('/admin/products', { params })
  return {
    items: data.items.map(mapProductListItem),
    page: data.page,
    size: data.page_size,
    total: data.total,
  }
}

export async function getAdminProduct(productId: string): Promise<AdminProductDetail | null> {
  try {
    const { data } = await apiClient.get<RawAdminProductDetail>(`/admin/products/${productId}`)
    return mapProductDetail(data)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null
    }
    throw error
  }
}

export async function createAdminProduct(data: ProductCreateData): Promise<AdminProductDetail> {
  try {
    const response = await apiClient.post<RawAdminProductDetail>('/admin/products', {
      name: data.name,
      slug: data.slug,
      type: data.type,
      category_id: Number(data.category_id),
      brand_id: Number(data.brand_id),
      description: data.description,
      is_active: data.is_active,
      specs: data.specs,
    })
    return mapProductDetail(response.data)
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && error.code === 'product_slug_taken') {
      throw new DuplicateProductSlugError()
    }
    throw error
  }
}

export async function updateAdminProduct(
  productId: string,
  data: ProductCreateData,
): Promise<AdminProductDetail> {
  try {
    const response = await apiClient.patch<RawAdminProductDetail>(`/admin/products/${productId}`, {
      name: data.name,
      slug: data.slug,
      type: data.type,
      category_id: Number(data.category_id),
      brand_id: Number(data.brand_id),
      description: data.description,
      is_active: data.is_active,
    })
    return mapProductDetail(response.data)
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && error.code === 'product_slug_taken') {
      throw new DuplicateProductSlugError()
    }
    throw error
  }
}

export async function setAdminProductStatus(productId: string, isActive: boolean): Promise<void> {
  await apiClient.patch(`/admin/products/${productId}`, { is_active: isActive })
}

export async function deleteAdminProduct(productId: string): Promise<void> {
  await apiClient.delete(`/admin/products/${productId}`)
}

export async function createAdminVariant(
  productId: string,
  data: VariantData,
): Promise<ProductVariant> {
  try {
    const response = await apiClient.post<RawAdminVariant>('/admin/variants', {
      product_id: Number(productId),
      sku: data.sku,
      attributes: data.attributes,
      price: data.price,
      compare_at_price: data.compare_at_price,
      stock: data.stock,
      weight_g: data.weight_g,
    })
    return mapVariant(response.data)
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && error.code === 'variant_sku_taken') {
      throw new DuplicateVariantSkuError()
    }
    throw error
  }
}

export async function updateAdminVariant(
  variantId: string,
  data: VariantData,
  previousStock?: number,
): Promise<ProductVariant> {
  const payload: Record<string, unknown> = {
    sku: data.sku,
    attributes: data.attributes,
    price: data.price,
    compare_at_price: data.compare_at_price,
    weight_g: data.weight_g,
  }
  if (previousStock !== undefined && data.stock !== previousStock) {
    payload.stock = data.stock
    payload.expected_stock = previousStock
  }

  try {
    const response = await apiClient.patch<RawAdminVariant>(`/admin/variants/${variantId}`, payload)
    return mapVariant(response.data)
  } catch (error) {
    if (error instanceof ApiError && error.status === 409 && error.code === 'variant_sku_taken') {
      throw new DuplicateVariantSkuError()
    }
    throw error
  }
}

export async function deleteAdminVariant(variantId: string): Promise<void> {
  await apiClient.delete(`/admin/variants/${variantId}`)
}

export async function uploadAdminImage(file: File): Promise<string> {
  const formData = new FormData()
  formData.append('file', file)
  const { data } = await apiClient.post<{ url: string }>('/admin/uploads', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data.url
}

export async function replaceAdminProductImages(
  productId: string,
  images: readonly ProductImageReplaceItem[],
): Promise<ProductImage[]> {
  const { data } = await apiClient.put<{ images: RawAdminImage[] }>(
    `/admin/products/${productId}/images`,
    {
      images: images.map((image) => ({
        ...(image.id !== undefined ? { id: Number(image.id) } : { url: image.url }),
        variant_id: image.variant_id == null ? null : Number(image.variant_id),
      })),
    },
  )
  return (data.images ?? []).map((image) => mapImage(productId, image))
}

