import { messages } from '@/lib/messages'

export interface ProductImage {
  id: string
  product_id: string
  variant_id: string | null
  url: string
  file_name: string
  sort_order: number
}

export type ImageDirection = 'up' | 'down'
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const maxSize = 5 * 1024 * 1024

export function validateImageFile(file: File): string | null {
  if (!allowedTypes.has(file.type)) return messages.productImages.mimeInvalid
  if (file.size === 0 || file.size > maxSize) return messages.productImages.sizeInvalid
  return null
}

export function createLocalProductImage(
  file: File,
  productId: string,
  variantId: string | null,
  sortOrder: number,
): ProductImage {
  const error = validateImageFile(file)
  if (error) throw new Error(error)
  return {
    id: crypto.randomUUID(),
    product_id: productId,
    variant_id: variantId,
    url: URL.createObjectURL(file),
    file_name: file.name,
    sort_order: sortOrder,
  }
}

export function orderedProductImages(images: readonly ProductImage[]): ProductImage[] {
  return [...images].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id, 'en'))
}

function normalizeOrder(images: readonly ProductImage[]): ProductImage[] {
  return images.map((image, sort_order) => ({ ...image, sort_order }))
}

export function moveProductImage(
  images: readonly ProductImage[],
  id: string,
  direction: ImageDirection,
): ProductImage[] {
  const ordered = orderedProductImages(images)
  const index = ordered.findIndex((image) => image.id === id)
  const target = index + (direction === 'up' ? -1 : 1)
  if (index < 0 || target < 0 || target >= ordered.length) return ordered
  const [image] = ordered.splice(index, 1)
  ordered.splice(target, 0, image)
  return normalizeOrder(ordered)
}

export function releaseProductImage(image: ProductImage): void {
  if (image.url.startsWith('blob:')) URL.revokeObjectURL(image.url)
}

export function removeLocalProductImage(
  images: readonly ProductImage[],
  id: string,
): ProductImage[] {
  const image = images.find((item) => item.id === id)
  if (image) releaseProductImage(image)
  return normalizeOrder(orderedProductImages(images).filter((item) => item.id !== id))
}

export function detachVariantImages(
  images: readonly ProductImage[],
  variantId: string,
): ProductImage[] {
  return images.map((image) =>
    image.variant_id === variantId ? { ...image, variant_id: null } : image,
  )
}
