import { ApiError, apiClient } from '@/api/client'
import { isMockApiEnabled } from '@/api/dataMode'

export interface OrderPaymentStatusView {
  code: string
  status: string
  total: number
  expires_at?: string | null
  payment: {
    status: string
    checkout_url: string | null
    paid_at: string | null
  } | null
}

const PAID_OR_FULFILLING_STATUSES = new Set(['paid', 'processing', 'shipping', 'delivered'])

export function isPaidOrderStatus(status: string): boolean {
  return PAID_OR_FULFILLING_STATUSES.has(status)
}

export function isSafeStripeCheckoutUrl(url: string | null | undefined): url is string {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname === 'checkout.stripe.com'
  } catch {
    return false
  }
}

export function getApiErrorStatus(error: unknown): number | null {
  if (error instanceof ApiError) {
    return error.status
  }
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status
    return typeof status === 'number' ? status : null
  }
  return null
}

export function isUnauthorizedError(error: unknown): boolean {
  return getApiErrorStatus(error) === 401
}

export function getMockOrderStatus(code: string): OrderPaymentStatusView {
  const upper = code.trim().toUpperCase()
  if (upper.includes('PENDING')) {
    return {
      code: upper,
      status: 'pending_payment',
      total: 38_500_000,
      expires_at: new Date(Date.now() + 35 * 60 * 1000).toISOString(),
      payment: {
        status: 'pending',
        checkout_url: 'https://checkout.stripe.com/c/pay/cs_test_demo',
        paid_at: null,
      },
    }
  }
  if (upper.includes('CANCEL')) {
    return {
      code: upper,
      status: 'cancelled',
      total: 38_500_000,
      payment: {
        status: 'expired',
        checkout_url: null,
        paid_at: null,
      },
    }
  }
  if (upper.includes('REFUND')) {
    return {
      code: upper,
      status: 'refunded',
      total: 38_500_000,
      payment: {
        status: 'refunded',
        checkout_url: null,
        paid_at: '2026-12-23T08:00:00Z',
      },
    }
  }
  return {
    code: upper,
    status: 'paid',
    total: 38_500_000,
    payment: {
      status: 'paid',
      checkout_url: null,
      paid_at: new Date().toISOString(),
    },
  }
}

export async function fetchOrderStatus(
  code: string,
  signal?: AbortSignal,
): Promise<OrderPaymentStatusView> {
  if (isMockApiEnabled()) {
    return getMockOrderStatus(code)
  }

  const response = await apiClient.get<OrderPaymentStatusView>(
    `/orders/${encodeURIComponent(code)}`,
    { signal },
  )
  return response.data
}

export async function cancelPendingOrder(code: string): Promise<OrderPaymentStatusView> {
  if (isMockApiEnabled()) {
    return {
      code: code.trim().toUpperCase(),
      status: 'cancelled',
      total: 38_500_000,
      payment: { status: 'expired', checkout_url: null, paid_at: null },
    }
  }

  const response = await apiClient.post<OrderPaymentStatusView>(
    `/orders/${encodeURIComponent(code)}/cancel`,
    {},
  )
  return response.data
}
