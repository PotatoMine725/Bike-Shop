import { ApiError, apiClient } from '@/api/client'
import { messages } from '@/lib/messages'
import type { CartMergePayload } from '@/stores/cartStore'

const FREE_SHIPPING_THRESHOLD = 5_000_000
const STANDARD_BIKE_SHIPPING_FEE = 150_000

export interface ShippingAddress {
  recipient: string
  phone: string
  line: string
  ward: string
  district: string | null
  province: string
}

export interface CheckoutPayload {
  contact_email: string
  shipping_address: ShippingAddress
  note: string | null
  coupon_code?: string
}

export interface OrderQuote {
  subtotal: number
  discount: number
  shipping_fee: number
  total: number
}

export interface CouponQuote {
  code: string
  type: 'percent' | 'fixed'
  value: number
  subtotal: number
  discount: number
  subtotal_after_discount: number
}

export interface CheckoutResult {
  code: string
  status: string
  total: number
  payment: {
    status: string
    checkout_url: string | null
  }
}

export interface CheckoutCartItem {
  variant_id: number
  sku: string
  product_name: string
  unit_price: number
  quantity: number
}

export interface ServerCartSummary {
  items: CheckoutCartItem[]
  total_quantity: number
  subtotal: number
}

export interface CheckoutFormValues {
  contactEmail: string
  recipient: string
  phone: string
  line: string
  ward: string
  district: string
  province: string
  note: string
}

export function computeMockQuote(
  items: CheckoutCartItem[],
  appliedCoupon: CouponQuote | null = null,
): OrderQuote {
  const subtotal = items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0)
  if (subtotal <= 0) {
    return { subtotal: 0, discount: 0, shipping_fee: 0, total: 0 }
  }
  const discount = appliedCoupon ? Math.min(appliedCoupon.discount, subtotal) : 0
  const afterDiscount = Math.max(0, subtotal - discount)
  const shipping_fee = afterDiscount >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_BIKE_SHIPPING_FEE
  return {
    subtotal,
    discount,
    shipping_fee,
    total: afterDiscount + shipping_fee,
  }
}

// Same rule as `EMAIL_PATTERN` on the server, so a typo is reported before the order is sent.
const EMAIL_ATOM = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
const EMAIL_LABEL = '[A-Za-z0-9-]+'
const EMAIL_PATTERN = new RegExp(
  `^${EMAIL_ATOM}(\\.${EMAIL_ATOM})*@${EMAIL_LABEL}(\\.${EMAIL_LABEL})+$`,
)
const VN_PHONE_CLEAN_PATTERN = /^(0|\+84)\d{9,10}$/
const PHONE_ALLOWED_CHARS = /^[0-9+\s.-]+$/

export function validateCheckoutValues(values: CheckoutFormValues): string | null {
  const email = values.contactEmail.trim()
  const recipient = values.recipient.trim()
  const phone = values.phone.trim()
  const line = values.line.trim()
  const ward = values.ward.trim()
  const province = values.province.trim()

  if (!email || !recipient || !phone || !line || !ward || !province) {
    return messages.checkoutValidationError
  }
  if (!EMAIL_PATTERN.test(email)) {
    return messages.checkoutInvalidEmail
  }
  const cleanedPhone = phone.replace(/[\s.-]/g, '')
  if (!PHONE_ALLOWED_CHARS.test(phone) || !VN_PHONE_CLEAN_PATTERN.test(cleanedPhone)) {
    return messages.checkoutInvalidPhone
  }
  return null
}

export function buildCheckoutPayload(values: CheckoutFormValues): CheckoutPayload {
  const district = values.district.trim()
  const note = values.note.trim()
  return {
    contact_email: values.contactEmail.trim(),
    shipping_address: {
      recipient: values.recipient.trim(),
      phone: values.phone.trim(),
      line: values.line.trim(),
      ward: values.ward.trim(),
      district: district.length > 0 ? district : null,
      province: values.province.trim(),
    },
    note: note.length > 0 ? note : null,
  }
}

const COUPON_ERROR_CODES = new Set([
  'coupon_not_found',
  'coupon_expired',
  'coupon_not_started',
  'coupon_min_order_not_met',
  'coupon_exhausted',
])

export function mapCheckoutError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return messages.checkoutAuthRequired
    if (COUPON_ERROR_CODES.has(error.code)) {
      return mapCouponError(error)
    }
    if (error.code === 'insufficient_stock' || error.code === 'product_unavailable') {
      return error.message || messages.checkoutStockError
    }
    if (error.code === 'pending_order_exists') {
      return error.message || messages.checkoutPendingOrderExists
    }
    if (error.code === 'order_total_too_low') {
      return error.message || messages.checkoutOrderTotalTooLow
    }
    if (error.code === 'cart_empty') return messages.checkoutEmptyCart
    if (error.code === 'validation_error' || error.status === 422) {
      if (/phone/i.test(error.message)) {
        return messages.checkoutInvalidPhone
      }
      return messages.checkoutValidationError
    }
    if (error.message) return error.message
  }
  return messages.checkoutSubmitFailure
}

const MAX_MERGE_BATCH_SIZE = 100

export async function mergePendingGuestCart(
  payload: CartMergePayload,
  signal?: AbortSignal,
): Promise<void> {
  if (payload.items.length === 0) return
  for (let start = 0; start < payload.items.length; start += MAX_MERGE_BATCH_SIZE) {
    const batch = payload.items.slice(start, start + MAX_MERGE_BATCH_SIZE)
    await apiClient.post('/cart/merge', { items: batch }, { signal })
  }
}

export async function fetchServerCartSummary(signal?: AbortSignal): Promise<ServerCartSummary> {
  const response = await apiClient.get<ServerCartSummary>('/cart', { signal })
  return response.data
}

export async function fetchOrderQuote(
  signal?: AbortSignal,
  couponCode?: string | null,
): Promise<OrderQuote> {
  const body = couponCode ? { coupon_code: couponCode } : {}
  const response = await apiClient.post<OrderQuote>('/orders/quote', body, { signal })
  return response.data
}

export async function validateCouponCode(code: string, subtotal: number): Promise<CouponQuote> {
  const response = await apiClient.post<CouponQuote>('/coupons/validate', {
    code: code.trim(),
    subtotal,
  })
  return response.data
}

export function validateMockCouponCode(code: string, subtotal: number): CouponQuote {
  const normalized = code.trim().toUpperCase()
  if (normalized === 'GIAM10') {
    const discount = Math.floor(subtotal * 0.1)
    return {
      code: 'GIAM10',
      type: 'percent',
      value: 10,
      subtotal,
      discount,
      subtotal_after_discount: Math.max(0, subtotal - discount),
    }
  }
  if (normalized === 'GIAM200K') {
    const discount = Math.min(200_000, subtotal)
    return {
      code: 'GIAM200K',
      type: 'fixed',
      value: 200_000,
      subtotal,
      discount,
      subtotal_after_discount: Math.max(0, subtotal - discount),
    }
  }
  throw new ApiError(messages.checkoutCouponNotFound, 404, 'coupon_not_found')
}

export function mapCouponError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return messages.checkoutAuthRequired
    if (error.code === 'coupon_not_found' || error.status === 404) {
      return messages.checkoutCouponNotFound
    }
    if (error.code === 'coupon_expired') return messages.checkoutCouponExpired
    if (error.code === 'coupon_not_started') return messages.checkoutCouponNotStarted
    if (error.code === 'coupon_min_order_not_met') return messages.checkoutCouponMinOrder
    if (error.code === 'coupon_exhausted' || error.status === 409) {
      return messages.checkoutCouponExhausted
    }
    if (error.message) return error.message
  }
  return messages.checkoutCouponError
}

export async function submitOrderCheckout(payload: CheckoutPayload): Promise<CheckoutResult> {
  const response = await apiClient.post<CheckoutResult>('/orders/checkout', payload)
  return response.data
}

export function createMockCheckoutResult(total: number): CheckoutResult {
  const randomSuffix = String(Math.floor(1000 + Math.random() * 9000))
  return {
    code: `BK2612-${randomSuffix}`,
    status: 'pending_payment',
    total,
    payment: { status: 'pending', checkout_url: null },
  }
}
