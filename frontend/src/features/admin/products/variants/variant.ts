import { messages } from '@/lib/messages'

export interface VariantData {
  sku: string
  attributes: { size?: string; color?: string; [key: string]: string | undefined }
  price: number
  compare_at_price: number | null
  stock: number
  weight_g: number | null
}

export interface ProductVariant extends VariantData {
  id: string
  product_id: string
}

export interface VariantFormValues {
  sku: string
  size: string
  color: string
  price: string
  compare_at_price: string
  stock: string
  weight_g: string
}

export type VariantErrors = Partial<Record<keyof VariantFormValues, string>>
type VariantValidation =
  { success: true; data: VariantData } | { success: false; errors: VariantErrors }

export class DuplicateVariantSkuError extends Error {
  constructor() {
    super('Duplicate variant SKU')
    this.name = 'DuplicateVariantSkuError'
  }
}

export function variantFormValues(variant?: ProductVariant): VariantFormValues {
  return {
    sku: variant?.sku ?? '',
    size: variant?.attributes.size ?? '',
    color: variant?.attributes.color ?? '',
    price: variant ? String(variant.price) : '',
    compare_at_price: variant?.compare_at_price == null ? '' : String(variant.compare_at_price),
    stock: variant ? String(variant.stock) : '0',
    weight_g: variant?.weight_g == null ? '' : String(variant.weight_g),
  }
}

const MAX_SKU_LENGTH = 64
const MAX_DB_INTEGER = 2_147_483_647

function integer(value: string, max = Number.MAX_SAFE_INTEGER): number | undefined {
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return undefined
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) && parsed <= max ? parsed : undefined
}

export function validateVariant(
  values: VariantFormValues,
  existingAttributes: VariantData['attributes'] = {},
): VariantValidation {
  const errors: VariantErrors = {}
  const sku = values.sku.trim()
  const price = integer(values.price)
  const stock = integer(values.stock, MAX_DB_INTEGER)
  const comparePrice =
    values.compare_at_price.trim() === '' ? null : integer(values.compare_at_price)
  const weight = values.weight_g.trim() === '' ? null : integer(values.weight_g, MAX_DB_INTEGER)

  if (!sku) errors.sku = messages.productVariants.skuRequired
  else if (sku.length > MAX_SKU_LENGTH) errors.sku = messages.productVariants.skuTooLong
  if (price === undefined) errors.price = messages.productVariants.integerInvalid
  if (stock === undefined) errors.stock = messages.productVariants.dbIntegerInvalid
  if (comparePrice === undefined) errors.compare_at_price = messages.productVariants.integerInvalid
  else if (comparePrice !== null && price !== undefined && comparePrice < price)
    errors.compare_at_price = messages.productVariants.comparePriceInvalid
  if (weight === undefined) errors.weight_g = messages.productVariants.dbIntegerInvalid

  if (
    Object.keys(errors).length ||
    price === undefined ||
    stock === undefined ||
    comparePrice === undefined ||
    weight === undefined
  )
    return { success: false, errors }
  const attributes: VariantData['attributes'] = { ...existingAttributes }
  delete attributes.size
  delete attributes.color
  if (values.size.trim()) attributes.size = values.size.trim()
  if (values.color.trim()) attributes.color = values.color.trim()
  return {
    success: true,
    data: { sku, attributes, price, compare_at_price: comparePrice, stock, weight_g: weight },
  }
}

export function calculateProductInventory(variants: readonly ProductVariant[]): {
  min_price: number
  stock: number
} {
  let stock = 0
  for (const variant of variants) {
    if (!Number.isSafeInteger(stock + variant.stock)) {
      throw new RangeError('Inventory total exceeds safe integer range')
    }
    stock += variant.stock
  }
  return {
    min_price: variants.length ? Math.min(...variants.map((variant) => variant.price)) : 0,
    stock,
  }
}
