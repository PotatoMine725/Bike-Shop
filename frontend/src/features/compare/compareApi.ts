import { ApiError, apiClient } from '@/api/client'
import { isMockApiEnabled } from '@/api/dataMode'

export const MAX_COMPARE_ITEMS = 3

export interface ComparableProductSummary {
  id: number
  slug: string
  name: string
  brand: string
  category: string
  min_price: number
  in_stock: boolean
  image_url: string | null
}

export interface ComparableVariant {
  id: number
  sku: string
  attributes: {
    size?: string
    color?: string
    [key: string]: string | undefined
  }
  price: number
  compare_at_price?: number | null
  stock: number
}

export interface ComparableProductDetail extends ComparableProductSummary {
  specs?: Record<string, string | number | boolean | null>
  variants?: ComparableVariant[]
  images?: { url: string; variant_id?: number | null }[]
}

interface ProductPageResponse {
  items: ComparableProductSummary[]
  page: number
  page_size: number
  total: number
}

export function parseCompareSlugs(raw: string | null): string[] {
  if (!raw) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of raw.split(',')) {
    const slug = part.trim()
    if (!slug || seen.has(slug)) continue
    seen.add(slug)
    result.push(slug)
    if (result.length >= MAX_COMPARE_ITEMS) break
  }
  return result
}

export const MOCK_COMPARABLE_PRODUCTS: ComparableProductDetail[] = [
  {
    id: 1,
    slug: 'aerion-r7-carbon',
    name: 'Aerion R7 Carbon',
    brand: 'Aerion',
    category: 'Xe đạp Road',
    min_price: 38_500_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1789145349184-bb9032f6caa9?auto=format&fit=crop&w=900&q=85',
    specs: {
      frame: 'Carbon T800 Aero Monocoque',
      fork: 'Full Carbon Tapered',
      drivetrain: 'Shimano 105 Di2 2×12 tốc độ',
      brakes: 'Đĩa thuỷ lực Shimano 105 160mm',
      wheel_size: '700c',
      weight: '8.1 kg',
    },
    variants: [
      {
        id: 101,
        sku: 'RD-S',
        attributes: { color: 'Đen nhám', size: 'S' },
        price: 38_500_000,
        compare_at_price: null,
        stock: 3,
      },
      {
        id: 102,
        sku: 'RD-M',
        attributes: { color: 'Đen nhám', size: 'M' },
        price: 38_500_000,
        compare_at_price: null,
        stock: 2,
      },
      {
        id: 103,
        sku: 'RD-L',
        attributes: { color: 'Trắng', size: 'L' },
        price: 38_500_000,
        compare_at_price: null,
        stock: 1,
      },
    ],
    images: [],
  },
  {
    id: 2,
    slug: 'velopath-gravel-gx',
    name: 'VeloPath Gravel GX',
    brand: 'VeloPath',
    category: 'Xe đạp Touring',
    min_price: 22_800_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1471506480208-91b3a4cc78be?auto=format&fit=crop&w=900&q=85',
    specs: {
      frame: 'Nhôm 6061 Double-Butted',
      fork: 'Carbon Gravel Mount',
      drivetrain: 'Shimano GRX 400 2×10 tốc độ',
      brakes: 'Đĩa thuỷ lực Shimano GRX',
      wheel_size: '700c',
      weight: '10.4 kg',
    },
    variants: [
      {
        id: 201,
        sku: 'GV-S',
        attributes: { color: 'Xanh rêu', size: 'S' },
        price: 22_800_000,
        compare_at_price: null,
        stock: 4,
      },
      {
        id: 202,
        sku: 'GV-M',
        attributes: { color: 'Xanh rêu', size: 'M' },
        price: 22_800_000,
        compare_at_price: null,
        stock: 5,
      },
    ],
    images: [],
  },
  {
    id: 3,
    slug: 'trailx-enduro-pro',
    name: 'TrailX Enduro Pro',
    brand: 'TrailX',
    category: 'Xe đạp MTB',
    min_price: 54_000_000,
    in_stock: true,
    image_url:
      'https://images.unsplash.com/photo-1657124148766-b467e259eda6?auto=format&fit=crop&w=900&q=85',
    specs: {
      frame: 'Carbon Full-Suspension 160mm',
      fork: 'RockShox Lyrik Select 160mm',
      drivetrain: 'SRAM GX Eagle 1×12 tốc độ',
      brakes: 'Đĩa thuỷ lực 4 piston 200mm',
      wheel_size: '29"',
      weight: '14.2 kg',
    },
    variants: [
      {
        id: 301,
        sku: 'MT-M',
        attributes: { color: 'Cam đen', size: 'M' },
        price: 54_000_000,
        compare_at_price: null,
        stock: 2,
      },
      {
        id: 302,
        sku: 'MT-L',
        attributes: { color: 'Cam đen', size: 'L' },
        price: 54_000_000,
        compare_at_price: null,
        stock: 1,
      },
    ],
    images: [],
  },
  {
    id: 4,
    slug: 'aerion-sprint-sl',
    name: 'Aerion Sprint SL',
    brand: 'Aerion',
    category: 'Xe đạp Road',
    min_price: 46_200_000,
    in_stock: false,
    image_url:
      'https://images.pexels.com/photos/5807638/pexels-photo-5807638.jpeg?auto=compress&cs=tinysrgb&w=900',
    specs: {
      frame: 'Carbon T1000 Ultra-Light',
      fork: 'Full Carbon Tapered',
      drivetrain: 'Shimano Ultegra Di2 2×12 tốc độ',
      brakes: 'Đĩa thuỷ lực Shimano Ultegra 160mm',
      wheel_size: '700c',
      weight: '7.4 kg',
    },
    variants: [
      {
        id: 401,
        sku: 'SP-M',
        attributes: { color: 'Đỏ carbon', size: 'M' },
        price: 46_200_000,
        compare_at_price: null,
        stock: 0,
      },
    ],
    images: [],
  },
]

export async function fetchComparableCatalog(
  signal?: AbortSignal,
): Promise<ComparableProductSummary[]> {
  if (isMockApiEnabled()) {
    return MOCK_COMPARABLE_PRODUCTS
  }

  const response = await apiClient.get<ProductPageResponse>('/products', {
    params: { page: 1, page_size: 100 },
    signal,
  })
  return response.data.items
}

export async function fetchComparableProduct(
  slug: string,
  signal?: AbortSignal,
): Promise<ComparableProductDetail> {
  if (isMockApiEnabled()) {
    const found = MOCK_COMPARABLE_PRODUCTS.find((item) => item.slug === slug)
    if (!found) {
      throw new ApiError('Product not found', 404, 'not_found')
    }
    return found
  }

  const response = await apiClient.get<ComparableProductDetail>(
    `/products/${encodeURIComponent(slug)}`,
    { signal },
  )
  return response.data
}
