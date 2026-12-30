import { apiClient } from '@/api/client'
import {
  useCartStore,
  type CartMergeAdjustment,
  type CartMergePayload,
  type GuestCartItem,
} from '@/stores/cartStore'

export const MAX_CART_LINE_QUANTITY = 99
export const MAX_MERGE_ITEMS = 100

export type CartLineStatus = 'ok' | 'insufficient_stock' | 'out_of_stock' | 'unavailable'

export interface CartItem {
  id: number
  variant_id: number
  sku: string
  attributes: Record<string, string>
  product_slug: string
  product_name: string
  image_url: string | null
  unit_price: number
  compare_at_price: number | null
  quantity: number
  stock: number
  line_total: number
  status: CartLineStatus
}

export interface CartData {
  items: CartItem[]
  total_quantity: number
  subtotal: number
}

export type CartAdjustment = CartMergeAdjustment

export interface MergeCartResponse {
  cart: CartData
  adjustments: CartAdjustment[]
}

export function buildGuestCartData(stored: GuestCartItem[]): CartData {
  const items: CartItem[] = stored.map((entry) => {
    const status: CartLineStatus =
      entry.stock <= 0
        ? 'out_of_stock'
        : entry.quantity > entry.stock
          ? 'insufficient_stock'
          : 'ok'

    return {
      id: entry.variant_id,
      variant_id: entry.variant_id,
      sku: entry.sku,
      attributes: entry.attributes ?? {},
      product_slug: entry.product_slug,
      product_name: entry.product_name,
      image_url: entry.image_url ?? null,
      unit_price: entry.unit_price,
      compare_at_price: null,
      quantity: entry.quantity,
      stock: entry.stock,
      line_total: entry.unit_price * entry.quantity,
      status,
    }
  })

  const total_quantity = items.reduce((sum, item) => sum + item.quantity, 0)
  const subtotal = items
    .filter((item) => item.status === 'ok')
    .reduce((sum, item) => sum + item.line_total, 0)

  return { items, total_quantity, subtotal }
}

export async function fetchServerCart(signal?: AbortSignal): Promise<CartData> {
  const response = await apiClient.get<CartData>('/cart', { signal })
  return response.data
}

let inFlightMergePromise: Promise<MergeCartResponse> | null = null

export async function syncGuestCartAndFetchServerCart(signal?: AbortSignal): Promise<CartData> {
  const pendingPayload = useCartStore.getState().toMergePayload()
  if (pendingPayload.items.length > 0) {
    if (!inFlightMergePromise) {
      // Do not bind to the first caller's AbortSignal so an unmounting caller
      // cannot abort a shared merge awaited by another mounted consumer.
      inFlightMergePromise = mergeGuestCartToServer(pendingPayload)
        .then((merged) => {
          useCartStore.getState().setMergeAdjustments(merged.adjustments)
          useCartStore.getState().clearCart()
          return merged
        })
        .finally(() => {
          inFlightMergePromise = null
        })
    }
    const merged = await inFlightMergePromise
    return merged.cart
  }
  return fetchServerCart(signal)
}

export async function mergeGuestCartToServer(
  payload: CartMergePayload,
  signal?: AbortSignal,
): Promise<MergeCartResponse> {
  const normalized = payload.items.map((item) => ({
    variant_id: item.variant_id,
    quantity: Math.min(item.quantity, MAX_CART_LINE_QUANTITY),
  }))

  let latestCart: CartData = { items: [], total_quantity: 0, subtotal: 0 }
  const allAdjustments: CartAdjustment[] = []

  for (let start = 0; start < normalized.length; start += MAX_MERGE_ITEMS) {
    const batch = normalized.slice(start, start + MAX_MERGE_ITEMS)
    const response = await apiClient.post<MergeCartResponse>(
      '/cart/merge',
      { items: batch },
      { signal },
    )
    latestCart = response.data.cart
    allAdjustments.push(...response.data.adjustments)
  }

  return { cart: latestCart, adjustments: allAdjustments }
}

export async function updateServerCartItem(itemId: number, quantity: number): Promise<CartData> {
  const response = await apiClient.patch<CartData>(`/cart/items/${itemId}`, { quantity })
  return response.data
}

export async function deleteServerCartItem(itemId: number): Promise<CartData> {
  const response = await apiClient.delete<CartData>(`/cart/items/${itemId}`)
  return response.data
}
