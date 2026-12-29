import type { ProductImage } from './images/productImage'
import type { ProductVariant } from './variants/variant'

export type AdminProductType = 'bike' | 'part' | 'accessory'
export type AdminProductStatusFilter = 'all' | 'active' | 'inactive'

export interface AdminProduct {
  id: string
  name: string
  slug: string
  type: AdminProductType
  category_id: string
  category_name: string
  brand_name: string
  description?: string
  min_price: number
  stock: number
  is_active: boolean
}

export interface AdminProductCategory {
  id: string
  name: string
  type: AdminProductType
}

export interface AdminProductBrand {
  id: string
  name: string
}

export interface AdminProductDetail extends AdminProduct {
  brand_id: string
  description: string
  variants: ProductVariant[]
  images: ProductImage[]
}

export interface AdminProductFilters {
  q: string
  type: AdminProductType | ''
  category_id: string
  status: AdminProductStatusFilter
}

export interface AdminProductQuery extends AdminProductFilters {
  page: number
  size: number
}

export interface AdminProductResult {
  items: AdminProduct[]
  total: number
  page: number
  size: number
}

export const defaultProductQuery: AdminProductQuery = {
  q: '',
  type: '',
  category_id: '',
  status: 'all',
  page: 1,
  size: 10,
}
