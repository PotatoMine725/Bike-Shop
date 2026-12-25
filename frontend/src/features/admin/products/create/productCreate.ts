import { messages } from '@/lib/messages'

type ProductType = 'bike' | 'part' | 'accessory'

export interface ProductCreateValues {
  name: string
  slug: string
  type: ProductType | ''
  category_id: string
  brand_id: string
  description: string
  is_active: boolean
}

export interface ProductCreateData extends Omit<ProductCreateValues, 'type'> {
  type: ProductType
  specs: Record<string, never>
}

export interface ProductCreateOptions {
  categories: readonly { id: string; name: string; type: ProductType }[]
  brands: readonly { id: string; name: string }[]
}

export type ProductCreateErrors = Partial<Record<keyof ProductCreateValues, string>>

export const defaultProductCreateValues: ProductCreateValues = {
  name: '',
  slug: '',
  type: 'bike',
  category_id: '',
  brand_id: '',
  description: '',
  is_active: false,
}

export class DuplicateProductSlugError extends Error {
  constructor() {
    super('Duplicate product slug')
    this.name = 'DuplicateProductSlugError'
  }
}

export function createProductSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

type ValidationResult =
  { success: true; data: ProductCreateData } | { success: false; errors: ProductCreateErrors }

const MAX_PRODUCT_TEXT_LENGTH = 200

export function validateProductCreate(
  values: ProductCreateValues,
  options: ProductCreateOptions,
): ValidationResult {
  const errors: ProductCreateErrors = {}
  const name = values.name.trim()
  const slug = values.slug.trim()
  const type = values.type

  if (!name) errors.name = messages.productCreate.nameRequired
  else if (name.length > MAX_PRODUCT_TEXT_LENGTH) errors.name = messages.productCreate.nameTooLong

  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.slug = messages.productCreate.slugInvalid
  else if (slug.length > MAX_PRODUCT_TEXT_LENGTH) errors.slug = messages.productCreate.slugTooLong
  if (!type || !Object.hasOwn(messages.productCreate.typeLabels, type))
    errors.type = messages.productCreate.typeRequired
  if (
    !options.categories.some(
      (category) => category.id === values.category_id && category.type === type,
    )
  )
    errors.category_id = messages.productCreate.categoryInvalid
  if (!options.brands.some((brand) => brand.id === values.brand_id))
    errors.brand_id = messages.productCreate.brandInvalid

  if (!type || Object.keys(errors).length > 0) return { success: false, errors }

  return {
    success: true,
    data: { ...values, name, slug, type, description: values.description.trim(), specs: {} },
  }
}
