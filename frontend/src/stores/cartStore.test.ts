import { GUEST_CART_KEY, readStoredCart, useCartStore, type GuestCartItem } from '@/stores/cartStore'

const sampleRoadBike: Omit<GuestCartItem, 'quantity'> = {
  variant_id: 3,
  sku: 'ROAD-001-S-DEN',
  product_slug: 'aerion-r7-carbon',
  product_name: 'Aerion R7 Carbon',
  image_url: '/placeholder/products/1-1.jpg',
  attributes: { size: 'S', color: 'Đen' },
  unit_price: 38_500_000,
  stock: 3,
}

beforeEach(() => {
  localStorage.removeItem(GUEST_CART_KEY)
  useCartStore.getState().clearCart()
})

test('adds items, merges duplicate variants, and caps quantity at stock and 99', () => {
  useCartStore.getState().addItem(sampleRoadBike, 2)
  useCartStore.getState().addItem(sampleRoadBike, 5)

  const items = useCartStore.getState().items
  expect(items).toHaveLength(1)
  expect(items[0].quantity).toBe(3)
  expect(useCartStore.getState().totalQuantity()).toBe(3)
  expect(useCartStore.getState().subtotal()).toBe(115_500_000)

  const stored = JSON.parse(localStorage.getItem(GUEST_CART_KEY) ?? '[]') as GuestCartItem[]
  expect(stored).toHaveLength(1)
  expect(stored[0].variant_id).toBe(3)
})

test('updates quantity, removes item when quantity <= 0, and builds merge payload per #54', () => {
  useCartStore.getState().addItem(sampleRoadBike, 2)
  useCartStore.getState().updateQuantity(3, 1)

  expect(useCartStore.getState().items[0].quantity).toBe(1)
  expect(useCartStore.getState().toMergePayload()).toEqual({
    items: [{ variant_id: 3, quantity: 1 }],
  })

  useCartStore.getState().updateQuantity(3, 0)
  expect(useCartStore.getState().items).toHaveLength(0)
})

test('ignores adding out-of-stock, non-positive, or non-integer quantities', () => {
  useCartStore.getState().addItem({ ...sampleRoadBike, stock: 0 }, 1)
  useCartStore.getState().addItem(sampleRoadBike, 0)
  useCartStore.getState().addItem(sampleRoadBike, Number.NaN)
  useCartStore.getState().addItem(sampleRoadBike, 1.5)

  expect(useCartStore.getState().items).toHaveLength(0)

  useCartStore.getState().addItem(sampleRoadBike, 2)
  useCartStore.getState().updateQuantity(3, Number.NaN)
  expect(useCartStore.getState().items[0].quantity).toBe(2)
})

test('filters out corrupted entries and clamps quantity when reading localStorage', () => {
  localStorage.setItem(
    GUEST_CART_KEY,
    JSON.stringify([
      { variant_id: 1, quantity: 2 },
      { ...sampleRoadBike, quantity: 10 },
      { ...sampleRoadBike, variant_id: 9, stock: 0, quantity: 1 },
    ]),
  )

  const parsed = readStoredCart()
  expect(parsed).toHaveLength(1)
  expect(parsed[0].variant_id).toBe(3)
  expect(parsed[0].quantity).toBe(3)
})
