import { apiClient } from '@/api/client'
import type { CartData } from '@/features/cart/cartData'
import {
  getMockCatalogProductBySlug,
  type MockCatalogProduct,
} from '@/features/catalog/catalogData'
import { useCartStore } from '@/stores/cartStore'

export interface ProductVariant {
  id: number
  sku: string
  attributes: Record<string, string>
  price: number
  compare_at_price: number | null
  stock: number
}

export interface ProductImage {
  url: string
  variant_id: number | null
}

export interface ProductDetailData {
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
  description: string
  specs: Record<string, string | number | boolean>
  avg_rating: number | null
  variants: ProductVariant[]
  images: ProductImage[]
}

export interface FrameSizeGuideRow {
  size: 'XS' | 'S' | 'M' | 'L' | 'XL'
  heightRange: string
  minCm: number
  maxCm: number
}

export const FRAME_SIZE_GUIDE: FrameSizeGuideRow[] = [
  { size: 'XS', heightRange: '150 – 159 cm', minCm: 150, maxCm: 159 },
  { size: 'S', heightRange: '160 – 169 cm', minCm: 160, maxCm: 169 },
  { size: 'M', heightRange: '170 – 177 cm', minCm: 170, maxCm: 177 },
  { size: 'L', heightRange: '178 – 185 cm', minCm: 178, maxCm: 185 },
  { size: 'XL', heightRange: '186 – 200 cm', minCm: 186, maxCm: 200 },
]

export function recommendFrameSize(heightCm: number): FrameSizeGuideRow['size'] | null {
  if (!Number.isFinite(heightCm)) return null
  const rounded = Math.round(heightCm)
  const matched = FRAME_SIZE_GUIDE.find((row) => rounded >= row.minCm && rounded <= row.maxCm)
  return matched ? matched.size : null
}

const AERION_DETAIL: ProductDetailData = {
  id: 1,
  slug: 'aerion-r7-carbon',
  name: 'Aerion R7 Carbon',
  brand: 'Aerion',
  brand_slug: 'aerion',
  category: 'Xe đạp Road',
  category_slug: 'road',
  min_price: 38_500_000,
  in_stock: true,
  image_url:
    'https://images.unsplash.com/photo-1789145349184-bb9032f6caa9?auto=format&fit=crop&w=1200&q=85',
  description:
    'Mẫu xe đạp đua khung carbon khí động học tối ưu tốc độ trên đường trường, trang bị bộ truyền động Shimano 105 12 tốc độ và phanh đĩa thuỷ lực chuẩn thi đấu.',
  specs: {
    'Chất liệu khung': 'Carbon T800',
    'Bộ truyền động': 'Shimano 105 R7100 2x12',
    'Hệ thống phanh': 'Phanh đĩa thuỷ lực Shimano 105',
    'Kích cỡ bánh': '700x28c',
    'Trọng lượng': '8.2 kg',
    'Bảo hành khung': '5 năm chính hãng',
  },
  avg_rating: 4.9,
  variants: [
    {
      id: 101,
      sku: 'ROAD-001-S-DEN',
      attributes: { color: 'Đen', size: 'S' },
      price: 38_500_000,
      compare_at_price: 41_000_000,
      stock: 4,
    },
    {
      id: 102,
      sku: 'ROAD-001-M-DEN',
      attributes: { color: 'Đen', size: 'M' },
      price: 38_500_000,
      compare_at_price: 41_000_000,
      stock: 2,
    },
    {
      id: 103,
      sku: 'ROAD-001-L-DEN',
      attributes: { color: 'Đen', size: 'L' },
      price: 38_500_000,
      compare_at_price: null,
      stock: 0,
    },
    {
      id: 104,
      sku: 'ROAD-001-S-DOCAM',
      attributes: { color: 'Đỏ cam', size: 'S' },
      price: 39_500_000,
      compare_at_price: null,
      stock: 3,
    },
    {
      id: 105,
      sku: 'ROAD-001-M-DOCAM',
      attributes: { color: 'Đỏ cam', size: 'M' },
      price: 39_500_000,
      compare_at_price: 42_000_000,
      stock: 5,
    },
    {
      id: 106,
      sku: 'ROAD-001-L-DOCAM',
      attributes: { color: 'Đỏ cam', size: 'L' },
      price: 39_500_000,
      compare_at_price: null,
      stock: 1,
    },
  ],
  images: [
    {
      url: 'https://images.unsplash.com/photo-1789145349184-bb9032f6caa9?auto=format&fit=crop&w=1200&q=85',
      variant_id: null,
    },
    {
      url: 'https://images.pexels.com/photos/5807638/pexels-photo-5807638.jpeg?auto=compress&cs=tinysrgb&w=1200',
      variant_id: null,
    },
    {
      url: 'https://images.pexels.com/photos/5807629/pexels-photo-5807629.jpeg?auto=compress&cs=tinysrgb&w=1200',
      variant_id: null,
    },
  ],
}

const VANQUISH_DETAIL: ProductDetailData = {
  id: 2,
  slug: 'vanquish-comp-carbon',
  name: 'Vanquish Comp Carbon',
  brand: 'TrailX',
  brand_slug: 'trailx',
  category: 'Xe đạp MTB',
  category_slug: 'mtb',
  min_price: 29_900_000,
  in_stock: true,
  image_url:
    'https://images.unsplash.com/photo-1657124148766-b467e259eda6?auto=format&fit=crop&w=1200&q=85',
  description:
    'Xe đạp địa hình khung carbon chịu lực cao, phuộc hơi hành trình 120mm giúp kiểm soát vững vàng trên địa hình dốc đá và đường mòn.',
  specs: {
    'Chất liệu khung': 'Carbon Toray T700',
    'Phuộc trước': 'Phuộc hơi 120mm có khoá hành trình',
    'Bộ truyền động': 'Shimano Deore XT 1x12',
    'Kích cỡ bánh': '29 inch',
    'Trọng lượng': '11.4 kg',
  },
  avg_rating: 4.8,
  variants: [
    {
      id: 201,
      sku: 'MTB-002-M-CAM',
      attributes: { color: 'Cam đen', size: 'M' },
      price: 29_900_000,
      compare_at_price: 32_500_000,
      stock: 3,
    },
    {
      id: 202,
      sku: 'MTB-002-L-CAM',
      attributes: { color: 'Cam đen', size: 'L' },
      price: 29_900_000,
      compare_at_price: 32_500_000,
      stock: 0,
    },
  ],
  images: [
    {
      url: 'https://images.unsplash.com/photo-1657124148766-b467e259eda6?auto=format&fit=crop&w=1200&q=85',
      variant_id: null,
    },
    {
      url: 'https://images.unsplash.com/photo-1600672221069-552a7f041615?auto=format&fit=crop&w=1200&q=85',
      variant_id: null,
    },
  ],
}

const MOCK_DETAILS: Record<string, ProductDetailData> = {
  'aerion-r7-carbon': AERION_DETAIL,
  'vanquish-comp-carbon': VANQUISH_DETAIL,
  'xe-dap-mau': { ...AERION_DETAIL, slug: 'xe-dap-mau' },
}

function buildFallbackMockDetail(product: MockCatalogProduct): ProductDetailData {
  const isAccessory = product.parent_category_slug === 'phu-kien'
  const colors = isAccessory ? ['Đen nhám', 'Cam đậm'] : ['Đen nhám', 'Xám titan']
  const sizes = product.frame_sizes.length > 0 ? product.frame_sizes : ['Tiêu chuẩn']

  const variants: ProductVariant[] = []
  let seq = 1
  for (const color of colors) {
    for (const size of sizes) {
      const stock = product.in_stock ? (seq % 4 === 0 ? 1 : 4) : 0
      variants.push({
        id: product.id * 100 + seq,
        sku: `${product.category_slug.toUpperCase()}-${String(product.id).padStart(3, '0')}-${size}-${seq}`,
        attributes: { color, size },
        price: product.min_price,
        compare_at_price: Math.round(product.min_price * 1.08),
        stock,
      })
      seq += 1
    }
  }

  const specs: Record<string, string | number | boolean> = isAccessory
    ? {
        'Thương hiệu': product.brand,
        'Phân loại': product.category,
        'Chất liệu': 'Polycarbonate + Nhôm CNC cao cấp',
        'Trọng lượng': '260 g',
        'Bảo hành': '12 tháng chính hãng',
      }
    : {
        'Thương hiệu': product.brand,
        'Dòng xe': product.category,
        'Chất liệu khung': 'Hợp kim nhôm 6061 / Carbon siêu nhẹ',
        'Bộ truyền động': 'Shimano chính hãng',
        'Hệ thống phanh': 'Phanh đĩa thuỷ lực an toàn',
        'Bảo hành khung': '5 năm chính hãng',
      }

  const primaryImage =
    product.image_url ??
    'https://images.unsplash.com/photo-1789145349184-bb9032f6caa9?auto=format&fit=crop&w=1200&q=85'

  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    brand: product.brand,
    brand_slug: product.brand_slug,
    category: product.category,
    category_slug: product.category_slug,
    min_price: product.min_price,
    in_stock: product.in_stock,
    image_url: primaryImage,
    description: isAccessory
      ? `${product.name} chính hãng từ ${product.brand}, thiết kế tối ưu an toàn và sự tiện dụng cho mọi hành trình đạp xe.`
      : `${product.name} thuộc dòng ${product.category.toLowerCase()} từ ${product.brand}, được cân chỉnh 24 điểm tại xưởng kỹ thuật Bike Shop trước khi giao đến tay bạn.`,
    specs,
    avg_rating: 4.7,
    variants,
    images: [
      { url: primaryImage, variant_id: null },
      {
        url: 'https://images.pexels.com/photos/5807638/pexels-photo-5807638.jpeg?auto=compress&cs=tinysrgb&w=1200',
        variant_id: null,
      },
    ],
  }
}

export function getMockProductDetail(slug: string): ProductDetailData | null {
  if (MOCK_DETAILS[slug]) return MOCK_DETAILS[slug]
  const catalogProduct = getMockCatalogProductBySlug(slug)
  return catalogProduct ? buildFallbackMockDetail(catalogProduct) : null
}

export async function fetchProductDetail(
  slug: string,
  signal?: AbortSignal,
): Promise<ProductDetailData> {
  const response = await apiClient.get<ProductDetailData>(
    `/products/${encodeURIComponent(slug)}`,
    { signal },
  )
  return response.data
}

export async function addServerCartItem(variantId: number, quantity: number): Promise<CartData> {
  const response = await apiClient.post<CartData>('/cart/items', {
    variant_id: variantId,
    quantity,
  })
  return response.data
}

export function addVariantToGuestCart(
  product: ProductDetailData,
  variant: ProductVariant,
  quantity: number,
): 'added' | 'limit_reached' {
  const store = useCartStore.getState()
  const before = store.items.find((entry) => entry.variant_id === variant.id)?.quantity ?? 0

  store.addItem(
    {
      variant_id: variant.id,
      sku: variant.sku,
      product_slug: product.slug,
      product_name: product.name,
      image_url: product.image_url,
      attributes: variant.attributes,
      unit_price: variant.price,
      stock: variant.stock,
    },
    quantity,
  )

  const after =
    useCartStore.getState().items.find((entry) => entry.variant_id === variant.id)?.quantity ?? 0
  return after > before ? 'added' : 'limit_reached'
}
