import { create } from 'zustand'

export const GUEST_CART_KEY = 'bike_shop_guest_cart'
const MAX_LINE_QUANTITY = 99

export interface GuestCartItem {
  variant_id: number
  sku: string
  product_slug: string
  product_name: string
  image_url: string | null
  attributes: Record<string, string>
  unit_price: number
  stock: number
  quantity: number
}

export interface CartMergePayload {
  items: Array<{ variant_id: number; quantity: number }>
}

export interface CartMergeAdjustment {
  variant_id: number
  requested: number
  quantity: number
  reason: 'unavailable' | 'out_of_stock' | 'quantity_reduced'
}

interface CartState {
  items: GuestCartItem[]
  mergeAdjustments: CartMergeAdjustment[]
  addItem: (item: Omit<GuestCartItem, 'quantity'>, quantity?: number) => void
  updateQuantity: (variantId: number, quantity: number) => void
  removeItem: (variantId: number) => void
  clearCart: () => void
  setMergeAdjustments: (adjustments: CartMergeAdjustment[]) => void
  clearMergeAdjustments: () => void
  /** Read via selector `useCartStore((s) => s.totalQuantity())` so components re-render on item changes. */
  totalQuantity: () => number
  /** Read via selector `useCartStore((s) => s.subtotal())` so components re-render on item changes. */
  subtotal: () => number
  toMergePayload: () => CartMergePayload
}

function clampQuantity(quantity: number, stock: number): number {
  if (!Number.isInteger(quantity) || !Number.isFinite(stock)) return 0
  const maxAllowed = Math.min(Math.max(Math.floor(stock), 0), MAX_LINE_QUANTITY)
  if (maxAllowed <= 0) return 0
  return Math.min(Math.max(quantity, 0), maxAllowed)
}

function isValidStoredItem(entry: unknown): entry is GuestCartItem {
  if (!entry || typeof entry !== 'object') return false
  const item = entry as Partial<GuestCartItem>
  return (
    Number.isInteger(item.variant_id) &&
    (item.variant_id as number) > 0 &&
    typeof item.sku === 'string' &&
    typeof item.product_slug === 'string' &&
    typeof item.product_name === 'string' &&
    (item.image_url === null || typeof item.image_url === 'string') &&
    typeof item.unit_price === 'number' &&
    Number.isFinite(item.unit_price) &&
    item.unit_price >= 0 &&
    typeof item.stock === 'number' &&
    Number.isFinite(item.stock) &&
    item.stock >= 0 &&
    Number.isInteger(item.quantity) &&
    (item.quantity as number) > 0
  )
}

export function readStoredCart(): GuestCartItem[] {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    const valid: GuestCartItem[] = []
    for (const entry of parsed) {
      if (!isValidStoredItem(entry)) continue
      const clamped = clampQuantity(entry.quantity, entry.stock)
      if (clamped <= 0) continue
      valid.push({
        ...entry,
        attributes:
          entry.attributes && typeof entry.attributes === 'object' ? entry.attributes : {},
        quantity: clamped,
      })
    }
    return valid
  } catch {
    return []
  }
}

function persistCart(items: GuestCartItem[]): void {
  try {
    if (items.length === 0) {
      localStorage.removeItem(GUEST_CART_KEY)
    } else {
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items))
    }
  } catch {
    // Ignore storage quota / private-mode write errors
  }
}

export const useCartStore = create<CartState>((set, get) => ({
  items: readStoredCart(),
  mergeAdjustments: [],

  addItem: (item, quantity = 1) => {
    if (
      !Number.isInteger(quantity) ||
      quantity <= 0 ||
      !Number.isFinite(item.stock) ||
      item.stock <= 0 ||
      !Number.isFinite(item.unit_price) ||
      item.unit_price < 0
    ) {
      return
    }
    set((state) => {
      const existing = state.items.find((entry) => entry.variant_id === item.variant_id)
      let nextItems: GuestCartItem[]
      if (existing) {
        const nextQty = clampQuantity(existing.quantity + quantity, item.stock)
        nextItems =
          nextQty > 0
            ? state.items.map((entry) =>
                entry.variant_id === item.variant_id
                  ? { ...entry, ...item, quantity: nextQty }
                  : entry,
              )
            : state.items.filter((entry) => entry.variant_id !== item.variant_id)
      } else {
        const clamped = clampQuantity(quantity, item.stock)
        if (clamped <= 0) return state
        nextItems = [...state.items, { ...item, quantity: clamped }]
      }
      persistCart(nextItems)
      return { items: nextItems }
    })
  },

  updateQuantity: (variantId, quantity) => {
    if (!Number.isInteger(quantity)) return
    set((state) => {
      const existing = state.items.find((entry) => entry.variant_id === variantId)
      if (!existing) return state
      const clamped = clampQuantity(quantity, existing.stock)
      const nextItems =
        clamped > 0
          ? state.items.map((entry) =>
              entry.variant_id === variantId ? { ...entry, quantity: clamped } : entry,
            )
          : state.items.filter((entry) => entry.variant_id !== variantId)
      persistCart(nextItems)
      return { items: nextItems }
    })
  },

  removeItem: (variantId) => {
    set((state) => {
      const nextItems = state.items.filter((entry) => entry.variant_id !== variantId)
      persistCart(nextItems)
      return { items: nextItems }
    })
  },

  clearCart: () => {
    persistCart([])
    set({ items: [] })
  },

  setMergeAdjustments: (adjustments) => {
    set({ mergeAdjustments: adjustments })
  },

  clearMergeAdjustments: () => {
    set({ mergeAdjustments: [] })
  },

  totalQuantity: () => get().items.reduce((sum, item) => sum + item.quantity, 0),

  subtotal: () => get().items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0),

  toMergePayload: () => ({
    items: get().items.map((item) => ({
      variant_id: item.variant_id,
      quantity: item.quantity,
    })),
  }),
}))
