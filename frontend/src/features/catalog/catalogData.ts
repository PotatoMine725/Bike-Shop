import { apiClient } from '@/api/client'

export type ProductSort = 'newest' | 'price_asc' | 'price_desc'

export interface CatalogProduct {
  id: number
  slug: string
  name: string
  brand: string
  brand_slug: string
  category: string
  category_slug: string
  min_price: number
  in_stock: boolean
  image_url: string | null
}

export interface ProductPageResponse {
  items: CatalogProduct[]
  page: number
  page_size: number
  total: number
}

export interface CatalogCategory {
  id: number
  name: string
  slug: string
  children: CatalogCategory[]
}

export interface FlatCategoryOption {
  slug: string
  label: string
}

export interface CatalogBrand {
  id: number
  name: string
  slug: string
  logo_url: string | null
}

export interface ProductFilters {
  q: string
  category: string
  brand: string
  min_price: number | null
  max_price: number | null
  frame_size: string
  sort: ProductSort
  page: number
  page_size: number
}

export interface MockCatalogProduct extends CatalogProduct {
  frame_sizes: string[]
  parent_category_slug: string
}

export const FRAME_SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL'] as const

export const MOCK_CATEGORIES: CatalogCategory[] = [
  {
    id: 1,
    name: 'Xe đạp',
    slug: 'xe-dap',
    children: [
      { id: 11, name: 'Xe đạp Road', slug: 'road', children: [] },
      { id: 12, name: 'Xe đạp MTB', slug: 'mtb', children: [] },
      { id: 13, name: 'Xe đạp Touring', slug: 'touring', children: [] },
      { id: 14, name: 'Xe đạp Hybrid', slug: 'hybrid', children: [] },
    ],
  },
  {
    id: 2,
    name: 'Phụ kiện',
    slug: 'phu-kien',
    children: [
      { id: 21, name: 'Mũ bảo hiểm', slug: 'helmet', children: [] },
      { id: 22, name: 'Đèn xe', slug: 'light', children: [] },
    ],
  },
]

export function flattenCategories(tree: CatalogCategory[], depth = 0): FlatCategoryOption[] {
  const result: FlatCategoryOption[] = []
  const prefix = depth > 0 ? `${'— '.repeat(depth)}` : ''
  for (const node of tree) {
    result.push({ slug: node.slug, label: `${prefix}${node.name}` })
    if (node.children && node.children.length > 0) {
      result.push(...flattenCategories(node.children, depth + 1))
    }
  }
  return result
}

export const MOCK_BRANDS: CatalogBrand[] = [
  { id: 1, name: 'Aerion', slug: 'aerion', logo_url: null },
  { id: 2, name: 'TrailX', slug: 'trailx', logo_url: null },
  { id: 3, name: 'VeloPath', slug: 'velopath', logo_url: null },
  { id: 4, name: 'Kinetix', slug: 'kinetix', logo_url: null },
]

const MOCK_PRODUCTS: MockCatalogProduct[] = [
  {
    id: 1,
    slug: 'aerion-r7-carbon',
    name: 'Aerion R7 Carbon',
    brand: 'Aerion',
    brand_slug: 'aerion',
    category: 'Xe đạp Road',
    category_slug: 'road',
    parent_category_slug: 'xe-dap',
    min_price: 38_500_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1789145349184-bb9032f6caa9?auto=format&fit=crop&w=900&q=85',
    frame_sizes: ['S', 'M', 'L'],
  },
  {
    id: 2,
    slug: 'vanquish-comp-carbon',
    name: 'Vanquish Comp Carbon',
    brand: 'TrailX',
    brand_slug: 'trailx',
    category: 'Xe đạp MTB',
    category_slug: 'mtb',
    parent_category_slug: 'xe-dap',
    min_price: 29_900_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1657124148766-b467e259eda6?auto=format&fit=crop&w=900&q=85',
    frame_sizes: ['M', 'L', 'XL'],
  },
  {
    id: 3,
    slug: 'nomad-tourer-pro',
    name: 'Nomad Tourer Pro',
    brand: 'VeloPath',
    brand_slug: 'velopath',
    category: 'Xe đạp Touring',
    category_slug: 'touring',
    parent_category_slug: 'xe-dap',
    min_price: 18_400_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1666477934090-63f55266b21c?auto=format&fit=crop&w=900&q=85',
    frame_sizes: ['S', 'M', 'L'],
  },
  {
    id: 4,
    slug: 'strider-urban-hybrid',
    name: 'Strider Urban Hybrid',
    brand: 'VeloPath',
    brand_slug: 'velopath',
    category: 'Xe đạp Hybrid',
    category_slug: 'hybrid',
    parent_category_slug: 'xe-dap',
    min_price: 12_900_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1657103454905-dc1853cf3746?auto=format&fit=crop&w=900&q=85',
    frame_sizes: ['XS', 'S', 'M'],
  },
  {
    id: 5,
    slug: 'aerion-sprint-sl',
    name: 'Aerion Sprint SL',
    brand: 'Aerion',
    brand_slug: 'aerion',
    category: 'Xe đạp Road',
    category_slug: 'road',
    parent_category_slug: 'xe-dap',
    min_price: 46_200_000,
    in_stock: true,
    image_url:
      'https://images.pexels.com/photos/5807638/pexels-photo-5807638.jpeg?auto=compress&cs=tinysrgb&w=900',
    frame_sizes: ['S', 'M', 'L'],
  },
  {
    id: 6,
    slug: 'summit-trail-29',
    name: 'Summit Trail 29',
    brand: 'TrailX',
    brand_slug: 'trailx',
    category: 'Xe đạp MTB',
    category_slug: 'mtb',
    parent_category_slug: 'xe-dap',
    min_price: 24_500_000,
    in_stock: false,
    image_url:
      'https://images.unsplash.com/photo-1600672221069-552a7f041615?auto=format&fit=crop&w=900&q=85',
    frame_sizes: ['M', 'L'],
  },
  {
    id: 7,
    slug: 'apex-aero-helmet',
    name: 'Mũ bảo hiểm Apex Aero',
    brand: 'Kinetix',
    brand_slug: 'kinetix',
    category: 'Mũ bảo hiểm',
    category_slug: 'helmet',
    parent_category_slug: 'phu-kien',
    min_price: 1_850_000,
    in_stock: true,
    image_url:
      'https://images.pexels.com/photos/5807629/pexels-photo-5807629.jpeg?auto=compress&cs=tinysrgb&w=900',
    frame_sizes: ['S', 'M', 'L'],
  },
  {
    id: 8,
    slug: 'lumen-pro-front-light',
    name: 'Đèn trước Lumen Pro 1200',
    brand: 'Kinetix',
    brand_slug: 'kinetix',
    category: 'Đèn xe',
    category_slug: 'light',
    parent_category_slug: 'phu-kien',
    min_price: 980_000,
    in_stock: true,
    image_url:
      'https://images.pexels.com/photos/9748609/pexels-photo-9748609.jpeg?auto=compress&cs=tinysrgb&w=900',
    frame_sizes: [],
  },
  {
    id: 9,
    slug: 'trailx-enduro-fs',
    name: 'TrailX Enduro Full Suspension',
    brand: 'TrailX',
    brand_slug: 'trailx',
    category: 'Xe đạp MTB',
    category_slug: 'mtb',
    parent_category_slug: 'xe-dap',
    min_price: 54_000_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1657124148766-b467e259eda6?auto=format&fit=crop&w=900&q=85',
    frame_sizes: ['M', 'L', 'XL'],
  },
  {
    id: 10,
    slug: 'velopath-gravel-gx',
    name: 'VeloPath Gravel GX',
    brand: 'VeloPath',
    brand_slug: 'velopath',
    category: 'Xe đạp Touring',
    category_slug: 'touring',
    parent_category_slug: 'xe-dap',
    min_price: 22_800_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1471506480208-91b3a4cc78be?auto=format&fit=crop&w=900&q=85',
    frame_sizes: ['S', 'M', 'L'],
  },
]

export function getMockCatalogProductBySlug(slug: string): MockCatalogProduct | null {
  return MOCK_PRODUCTS.find((product) => product.slug === slug) ?? null
}

export function filterMockProducts(filters: ProductFilters): ProductPageResponse {
  const query = filters.q.trim().toLowerCase()
  const filtered = MOCK_PRODUCTS.filter((product) => {
    if (query) {
      const haystack = `${product.name} ${product.brand} ${product.category}`.toLowerCase()
      if (!haystack.includes(query)) return false
    }
    if (
      filters.category &&
      product.category_slug !== filters.category &&
      product.parent_category_slug !== filters.category
    ) {
      return false
    }
    if (filters.brand && product.brand_slug !== filters.brand) return false
    if (filters.min_price !== null && product.min_price < filters.min_price) return false
    if (filters.max_price !== null && product.min_price > filters.max_price) return false
    if (filters.frame_size && !product.frame_sizes.includes(filters.frame_size)) return false
    return true
  })

  const sorted = [...filtered].sort((a, b) => {
    if (filters.sort === 'price_asc') return a.min_price - b.min_price
    if (filters.sort === 'price_desc') return b.min_price - a.min_price
    return b.id - a.id
  })

  const start = (filters.page - 1) * filters.page_size
  const items = sorted.slice(start, start + filters.page_size)

  return {
    items,
    page: filters.page,
    page_size: filters.page_size,
    total: sorted.length,
  }
}

export async function fetchProductPage(
  filters: ProductFilters,
  signal?: AbortSignal,
): Promise<ProductPageResponse> {
  const params: Record<string, string | number> = {
    sort: filters.sort,
    page: filters.page,
    page_size: filters.page_size,
  }
  if (filters.q.trim()) params.q = filters.q.trim()
  if (filters.category) params.category = filters.category
  if (filters.brand) params.brand = filters.brand
  if (filters.min_price !== null) params.min_price = filters.min_price
  if (filters.max_price !== null) params.max_price = filters.max_price
  if (filters.frame_size) params.frame_size = filters.frame_size

  const response = await apiClient.get<ProductPageResponse>('/products', { params, signal })
  return response.data
}

export async function fetchCatalogCategories(signal?: AbortSignal): Promise<CatalogCategory[]> {
  const response = await apiClient.get<CatalogCategory[]>('/categories', { signal })
  return response.data
}

export async function fetchCatalogBrands(signal?: AbortSignal): Promise<CatalogBrand[]> {
  const response = await apiClient.get<CatalogBrand[]>('/brands', { signal })
  return response.data
}
