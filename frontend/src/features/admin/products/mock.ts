import { DuplicateProductSlugError, type ProductCreateData } from './create/productCreate'
import {
  createLocalProductImage,
  detachVariantImages,
  moveProductImage,
  orderedProductImages,
  releaseProductImage,
  removeLocalProductImage,
  type ImageDirection,
  type ProductImage,
} from './images/productImage'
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
  calculateProductInventory,
  DuplicateVariantSkuError,
  type ProductVariant,
  type VariantData,
} from './variants/variant'

const categoryDefinitions = {
  road: { name: 'Đường trường', type: 'bike' },
  mtb: { name: 'Địa hình', type: 'bike' },
  city: { name: 'Thành phố', type: 'bike' },
  gravel: { name: 'Gravel', type: 'bike' },
  brakes: { name: 'Phanh', type: 'part' },
  tires: { name: 'Lốp xe', type: 'part' },
  helmets: { name: 'Mũ bảo hiểm', type: 'accessory' },
  lights: { name: 'Đèn xe', type: 'accessory' },
  locks: { name: 'Khóa xe', type: 'accessory' },
  bottles: { name: 'Bình nước', type: 'accessory' },
} as const satisfies Record<string, { name: string; type: AdminProductType }>

export const mockProductCategories: AdminProductCategory[] = Object.entries(
  categoryDefinitions,
).map(([id, category]) => ({ id, name: category.name, type: category.type }))

export const mockProductBrands: AdminProductBrand[] = [
  { id: 'aero', name: 'Aero' },
  { id: 'trail', name: 'Trail' },
  { id: 'cityline', name: 'Cityline' },
  { id: 'track', name: 'Track' },
  { id: 'velo', name: 'Velo' },
  { id: 'urban', name: 'Urban' },
]

const brandIdByName = new Map(mockProductBrands.map((brand) => [brand.name, brand.id]))

type FixtureProduct = Omit<AdminProduct, 'category_name' | 'category_id'> & {
  category_id: keyof typeof categoryDefinitions
}

const fixtureProducts: FixtureProduct[] = [
  {
    id: 'road-r2',
    name: 'Xe đạp đường trường Aero R2',
    slug: 'aero-r2',
    type: 'bike',
    category_id: 'road',
    brand_name: 'Aero',
    min_price: 12_500_000,
    stock: 8,
    is_active: true,
  },
  {
    id: 'trail-m1',
    name: 'Xe đạp địa hình Trail M1',
    slug: 'trail-m1',
    type: 'bike',
    category_id: 'mtb',
    brand_name: 'Trail',
    min_price: 7_690_000,
    stock: 6,
    is_active: true,
  },
  {
    id: 'city-c3',
    name: 'Xe đạp thành phố C3',
    slug: 'city-c3',
    type: 'bike',
    category_id: 'city',
    brand_name: 'Cityline',
    min_price: 4_290_000,
    stock: 14,
    is_active: true,
  },
  {
    id: 'gravel-g1',
    name: 'Xe đạp Gravel G1',
    slug: 'gravel-g1',
    type: 'bike',
    category_id: 'gravel',
    brand_name: 'Aero',
    min_price: 15_900_000,
    stock: 0,
    is_active: true,
  },
  {
    id: 'road-r1',
    name: 'Xe đạp đường trường Aero R1',
    slug: 'aero-r1',
    type: 'bike',
    category_id: 'road',
    brand_name: 'Aero',
    min_price: 9_900_000,
    stock: 2,
    is_active: false,
  },
  {
    id: 'trail-m2',
    name: 'Xe đạp địa hình Trail M2',
    slug: 'trail-m2',
    type: 'bike',
    category_id: 'mtb',
    brand_name: 'Trail',
    min_price: 11_200_000,
    stock: 5,
    is_active: true,
  },
  {
    id: 'brake-b1',
    name: 'Bộ phanh đĩa B1',
    slug: 'brake-b1',
    type: 'part',
    category_id: 'brakes',
    brand_name: 'Track',
    min_price: 890_000,
    stock: 20,
    is_active: true,
  },
  {
    id: 'brake-b2',
    name: 'Bộ phanh cơ B2',
    slug: 'brake-b2',
    type: 'part',
    category_id: 'brakes',
    brand_name: 'Track',
    min_price: 490_000,
    stock: 0,
    is_active: false,
  },
  {
    id: 'tire-t28',
    name: 'Lốp xe đường trường 700x28',
    slug: 'tire-700x28',
    type: 'part',
    category_id: 'tires',
    brand_name: 'Velo',
    min_price: 690_000,
    stock: 32,
    is_active: true,
  },
  {
    id: 'tire-t29',
    name: 'Lốp xe địa hình 29 inch',
    slug: 'tire-mtb-29',
    type: 'part',
    category_id: 'tires',
    brand_name: 'Velo',
    min_price: 790_000,
    stock: 17,
    is_active: true,
  },
  {
    id: 'helmet-u',
    name: 'Mũ bảo hiểm Urban',
    slug: 'helmet-urban',
    type: 'accessory',
    category_id: 'helmets',
    brand_name: 'Urban',
    min_price: 450_000,
    stock: 4,
    is_active: true,
  },
  {
    id: 'lamp-led',
    name: 'Đèn xe đạp LED',
    slug: 'lamp-led',
    type: 'accessory',
    category_id: 'lights',
    brand_name: 'Track',
    min_price: 225_000,
    stock: 5,
    is_active: true,
  },
  {
    id: 'lock-u',
    name: 'Khóa xe đạp chữ U',
    slug: 'lock-u',
    type: 'accessory',
    category_id: 'locks',
    brand_name: 'Urban',
    min_price: 360_000,
    stock: 12,
    is_active: true,
  },
  {
    id: 'bottle-b',
    name: 'Bình nước thể thao 650 ml',
    slug: 'bottle-650',
    type: 'accessory',
    category_id: 'bottles',
    brand_name: 'Velo',
    min_price: 140_000,
    stock: 28,
    is_active: true,
  },
  {
    id: 'lamp-mini',
    name: 'Đèn xe đạp Mini',
    slug: 'lamp-mini',
    type: 'accessory',
    category_id: 'lights',
    brand_name: 'Track',
    min_price: 180_000,
    stock: 0,
    is_active: false,
  },
]

function buildInitialMockProducts(): AdminProductDetail[] {
  return fixtureProducts.map((product) => ({
    ...product,
    category_name: categoryDefinitions[product.category_id].name,
    brand_id: brandIdByName.get(product.brand_name) ?? 'aero',
    description: '',
    variants: [
      {
        id: `${product.id}-default`,
        product_id: product.id,
        sku: product.slug.toUpperCase(),
        attributes: {},
        price: product.min_price,
        compare_at_price: null,
        stock: product.stock,
        weight_g: null,
      },
    ],
    images: [],
  }))
}

let mockProducts: AdminProductDetail[] = buildInitialMockProducts()
let nextCreatedProductId = 1
let nextCreatedVariantId = 1

export function resetMockAdminProducts(): void {
  for (const product of mockProducts) {
    for (const image of product.images) releaseProductImage(image)
  }
  mockProducts = buildInitialMockProducts()
  nextCreatedProductId = 1
  nextCreatedVariantId = 1
}

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
}

function cloneDetail(product: AdminProductDetail): AdminProductDetail {
  return {
    ...product,
    variants: product.variants.map((variant) => ({
      ...variant,
      attributes: { ...variant.attributes },
    })),
    images: orderedProductImages(product.images).map((image) => ({ ...image })),
  }
}

function findProductOrReject(productId: string): AdminProductDetail {
  const found = mockProducts.find((product) => product.id === productId)
  if (!found) throw new Error('Product not found')
  return found
}

function syncInventory(product: AdminProductDetail): void {
  const { min_price, stock } = calculateProductInventory(product.variants)
  product.min_price = min_price
  product.stock = stock
}

export function queryAdminProducts(
  products: readonly AdminProduct[],
  query: AdminProductQuery,
): AdminProductResult {
  const search = normalizeSearch(query.q)
  const matches = products
    .filter((product) => {
      const matchesSearch =
        normalizeSearch(product.name).includes(search) ||
        normalizeSearch(product.slug).includes(search)
      const matchesType = query.type === '' || product.type === query.type
      const matchesCategory = query.category_id === '' || product.category_id === query.category_id
      const matchesStatus =
        query.status === 'all' || product.is_active === (query.status === 'active')
      return matchesSearch && matchesType && matchesCategory && matchesStatus
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'vi-VN') || a.id.localeCompare(b.id, 'en'))

  const start = (query.page - 1) * query.size
  return {
    items: matches.slice(start, start + query.size),
    total: matches.length,
    page: query.page,
    size: query.size,
  }
}

export function getMockAdminProducts(query: AdminProductQuery): Promise<AdminProductResult> {
  return Promise.resolve(queryAdminProducts(mockProducts, query))
}

export function getMockAdminProduct(productId: string): Promise<AdminProductDetail | null> {
  const found = mockProducts.find((product) => product.id === productId)
  return Promise.resolve(found ? cloneDetail(found) : null)
}

export function createMockAdminProduct(data: ProductCreateData): Promise<AdminProduct> {
  const slug = data.slug.trim().toLowerCase()
  if (mockProducts.some((product) => product.slug.toLowerCase() === slug)) {
    return Promise.reject(new DuplicateProductSlugError())
  }
  const category = mockProductCategories.find(
    (item) => item.id === data.category_id && item.type === data.type,
  )
  const brand = mockProductBrands.find((item) => item.id === data.brand_id)
  if (!category || !brand) {
    return Promise.reject(new Error('Invalid category or brand'))
  }
  const created: AdminProductDetail = {
    id: `demo-product-${nextCreatedProductId++}`,
    name: data.name.trim(),
    slug,
    type: data.type,
    category_id: category.id,
    category_name: category.name,
    brand_id: brand.id,
    brand_name: brand.name,
    description: data.description.trim(),
    min_price: 0,
    stock: 0,
    is_active: data.is_active,
    variants: [],
    images: [],
  }
  mockProducts.push(created)
  return Promise.resolve(cloneDetail(created))
}

export function updateMockAdminProduct(
  productId: string,
  data: ProductCreateData,
): Promise<AdminProductDetail> {
  try {
    const product = findProductOrReject(productId)
    const slug = data.slug.trim().toLowerCase()
    if (mockProducts.some((item) => item.id !== productId && item.slug.toLowerCase() === slug)) {
      return Promise.reject(new DuplicateProductSlugError())
    }
    const category = mockProductCategories.find(
      (item) => item.id === data.category_id && item.type === data.type,
    )
    const brand = mockProductBrands.find((item) => item.id === data.brand_id)
    if (!category || !brand) {
      return Promise.reject(new Error('Invalid category or brand'))
    }
    product.name = data.name.trim()
    product.slug = slug
    product.type = data.type
    product.category_id = category.id
    product.category_name = category.name
    product.brand_id = brand.id
    product.brand_name = brand.name
    product.description = data.description.trim()
    product.is_active = data.is_active
    return Promise.resolve(cloneDetail(product))
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('Unable to update product'))
  }
}

export function setMockProductStatus(productId: string, active: boolean): Promise<void> {
  try {
    const product = findProductOrReject(productId)
    product.is_active = active
    return Promise.resolve()
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('Unable to update status'))
  }
}

export function deleteMockAdminProduct(productId: string): Promise<void> {
  const index = mockProducts.findIndex((product) => product.id === productId)
  if (index < 0) return Promise.reject(new Error('Product not found'))
  const [removed] = mockProducts.splice(index, 1)
  for (const image of removed.images) releaseProductImage(image)
  return Promise.resolve()
}

export function saveMockProductVariant(
  productId: string,
  data: VariantData,
  variantId?: string,
): Promise<ProductVariant> {
  try {
    const product = findProductOrReject(productId)
    const sku = data.sku.trim()
    const normalizedSku = sku.toLowerCase()
    const duplicate = mockProducts.some((item) =>
      item.variants.some(
        (variant) => variant.id !== variantId && variant.sku.trim().toLowerCase() === normalizedSku,
      ),
    )
    if (duplicate) return Promise.reject(new DuplicateVariantSkuError())

    if (variantId) {
      const existing = product.variants.find((variant) => variant.id === variantId)
      if (!existing) return Promise.reject(new Error('Variant not found for product'))
      existing.sku = sku
      existing.attributes = { ...data.attributes }
      existing.price = data.price
      existing.compare_at_price = data.compare_at_price
      existing.stock = data.stock
      existing.weight_g = data.weight_g
      syncInventory(product)
      return Promise.resolve({ ...existing, attributes: { ...existing.attributes } })
    }

    const created: ProductVariant = {
      id: `demo-variant-${nextCreatedVariantId++}`,
      product_id: product.id,
      sku,
      attributes: { ...data.attributes },
      price: data.price,
      compare_at_price: data.compare_at_price,
      stock: data.stock,
      weight_g: data.weight_g,
    }
    product.variants.push(created)
    syncInventory(product)
    return Promise.resolve({ ...created, attributes: { ...created.attributes } })
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('Unable to save variant'))
  }
}

export function deleteMockProductVariant(productId: string, variantId: string): Promise<void> {
  try {
    const product = findProductOrReject(productId)
    const index = product.variants.findIndex((variant) => variant.id === variantId)
    if (index < 0) return Promise.reject(new Error('Variant not found'))
    product.variants.splice(index, 1)
    product.images = detachVariantImages(product.images, variantId)
    syncInventory(product)
    return Promise.resolve()
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('Unable to delete variant'))
  }
}

export function addMockProductImage(
  productId: string,
  file: File,
  variantId: string | null,
): Promise<ProductImage> {
  try {
    const product = findProductOrReject(productId)
    if (variantId !== null && !product.variants.some((variant) => variant.id === variantId)) {
      return Promise.reject(new Error('Variant not found for product'))
    }
    const image = createLocalProductImage(file, product.id, variantId, product.images.length)
    product.images = [...orderedProductImages(product.images), image]
    return Promise.resolve({ ...image })
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('Unable to upload image'))
  }
}

export function moveMockProductImage(
  productId: string,
  imageId: string,
  direction: ImageDirection,
): Promise<void> {
  try {
    const product = findProductOrReject(productId)
    product.images = moveProductImage(product.images, imageId, direction)
    return Promise.resolve()
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('Unable to reorder image'))
  }
}

export function assignMockProductImage(
  productId: string,
  imageId: string,
  variantId: string | null,
): Promise<void> {
  try {
    const product = findProductOrReject(productId)
    if (variantId !== null && !product.variants.some((variant) => variant.id === variantId)) {
      return Promise.reject(new Error('Variant not found for product'))
    }
    const image = product.images.find((item) => item.id === imageId)
    if (!image) return Promise.reject(new Error('Image not found'))
    image.variant_id = variantId
    return Promise.resolve()
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('Unable to assign image'))
  }
}

export function deleteMockProductImage(productId: string, imageId: string): Promise<void> {
  try {
    const product = findProductOrReject(productId)
    product.images = removeLocalProductImage(product.images, imageId)
    return Promise.resolve()
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('Unable to delete image'))
  }
}
