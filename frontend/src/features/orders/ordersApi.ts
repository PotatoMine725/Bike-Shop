import { ApiError, apiClient } from '@/api/client'
import { isMockApiEnabled } from '@/api/dataMode'

export type OrderStatus =
  | 'pending_payment'
  | 'paid'
  | 'processing'
  | 'shipping'
  | 'delivered'
  | 'cancelled'
  | 'refunding'
  | 'refunded'

export interface OrderSummary {
  code: string
  status: string
  total: number
  item_count: number
  created_at: string
}

export interface OrderListResponse {
  items: OrderSummary[]
  page: number
  page_size: number
  total: number
}

export interface OrderShippingAddress {
  recipient?: string
  phone?: string
  line?: string
  ward?: string
  district?: string | null
  province?: string
}

export interface OrderDetailItem {
  product_name: string
  sku?: string
  variant_label?: string
  quantity: number
  unit_price: number
  line_total: number
}

export interface OrderPaymentInfo {
  status: string
  checkout_url: string | null
  paid_at: string | null
}

export interface OrderDetail {
  code: string
  status: string
  subtotal?: number
  shipping_fee?: number
  discount?: number
  total: number
  created_at: string
  expires_at?: string | null
  contact_email?: string | null
  shipping_address?: OrderShippingAddress | null
  note?: string | null
  items?: OrderDetailItem[]
  payment: OrderPaymentInfo | null
}

export const ORDER_STATUS_FILTERS: readonly (OrderStatus | '')[] = [
  '',
  'pending_payment',
  'paid',
  'processing',
  'shipping',
  'delivered',
  'cancelled',
  'refunding',
  'refunded',
]

export function isValidOrderStatusFilter(value: string | null): value is OrderStatus {
  return Boolean(value && (ORDER_STATUS_FILTERS as readonly string[]).includes(value))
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

const MOCK_ORDER_DETAILS: OrderDetail[] = [
  {
    code: 'BK2612-0042',
    status: 'pending_payment',
    subtotal: 38_500_000,
    shipping_fee: 0,
    discount: 0,
    total: 38_500_000,
    created_at: '2026-12-23T08:15:00Z',
    expires_at: '2026-12-23T08:50:00Z',
    contact_email: 'an.nguyen@example.com',
    shipping_address: {
      recipient: 'Nguyễn Văn An',
      phone: '0901234567',
      line: '12 Nguyễn Huệ',
      ward: 'Phường Sài Gòn',
      district: 'Quận 1',
      province: 'TP. Hồ Chí Minh',
    },
    note: 'Giao giờ hành chính, gọi trước khi đến',
    items: [
      {
        product_name: 'Aerion R7 Carbon',
        sku: 'ROAD-001-S-DEN',
        variant_label: 'Đen · S',
        quantity: 1,
        unit_price: 38_500_000,
        line_total: 38_500_000,
      },
    ],
    payment: {
      status: 'pending',
      checkout_url: 'https://checkout.stripe.com/c/pay/cs_test_demo_order',
      paid_at: null,
    },
  },
  {
    code: 'BK2612-0039',
    status: 'shipping',
    subtotal: 22_800_000,
    shipping_fee: 0,
    discount: 500_000,
    total: 22_300_000,
    created_at: '2026-12-21T14:30:00Z',
    shipping_address: {
      recipient: 'Nguyễn Văn An',
      phone: '0901234567',
      line: '12 Nguyễn Huệ',
      ward: 'Phường Sài Gòn',
      district: 'Quận 1',
      province: 'TP. Hồ Chí Minh',
    },
    note: null,
    items: [
      {
        product_name: 'VeloPath Gravel GX',
        sku: 'TOUR-002-M-XANH',
        variant_label: 'Xanh rêu · M',
        quantity: 1,
        unit_price: 22_800_000,
        line_total: 22_800_000,
      },
    ],
    payment: {
      status: 'paid',
      checkout_url: null,
      paid_at: '2026-12-21T14:32:00Z',
    },
  },
  {
    code: 'BK2612-0031',
    status: 'delivered',
    subtotal: 1_960_000,
    shipping_fee: 35_000,
    discount: 0,
    total: 1_995_000,
    created_at: '2026-12-18T09:10:00Z',
    shipping_address: {
      recipient: 'Nguyễn Văn An',
      phone: '0901234567',
      line: '12 Nguyễn Huệ',
      ward: 'Phường Sài Gòn',
      district: 'Quận 1',
      province: 'TP. Hồ Chí Minh',
    },
    note: null,
    items: [
      {
        product_name: 'Đèn trước Lumen Pro 1200',
        sku: 'ACC-010-DEN',
        variant_label: 'Đen',
        quantity: 2,
        unit_price: 980_000,
        line_total: 1_960_000,
      },
    ],
    payment: {
      status: 'paid',
      checkout_url: null,
      paid_at: '2026-12-18T09:12:00Z',
    },
  },
]

export function getMockOrdersList(
  params: { page: number; pageSize: number; status?: string },
  cancelledCodes: ReadonlySet<string> = new Set(),
): OrderListResponse {
  const allSummaries: OrderSummary[] = MOCK_ORDER_DETAILS.map((order) => ({
    code: order.code,
    status: cancelledCodes.has(order.code) ? 'cancelled' : order.status,
    total: order.total,
    item_count: order.items?.reduce((sum, item) => sum + item.quantity, 0) ?? 1,
    created_at: order.created_at,
  }))

  const filtered = params.status
    ? allSummaries.filter((order) => order.status === params.status)
    : allSummaries
  const start = (params.page - 1) * params.pageSize
  return {
    items: filtered.slice(start, start + params.pageSize),
    page: params.page,
    page_size: params.pageSize,
    total: filtered.length,
  }
}

export function getMockOrderDetail(
  code: string,
  cancelledCodes: ReadonlySet<string> = new Set(),
): OrderDetail | null {
  const match = MOCK_ORDER_DETAILS.find((order) => order.code.toUpperCase() === code.toUpperCase())
  if (!match) return null
  if (cancelledCodes.has(match.code)) {
    return {
      ...match,
      status: 'cancelled',
      payment: { status: 'expired', checkout_url: null, paid_at: null },
    }
  }
  return match
}

export async function fetchMyOrders(
  params: { page: number; pageSize: number; status?: string },
  signal?: AbortSignal,
): Promise<OrderListResponse> {
  if (isMockApiEnabled()) {
    return getMockOrdersList(params)
  }

  const queryParams: Record<string, string | number> = {
    page: params.page,
    page_size: params.pageSize,
  }
  if (params.status) {
    queryParams.status = params.status
  }

  const response = await apiClient.get<OrderListResponse>('/orders', {
    params: queryParams,
    signal,
  })
  return response.data
}

export async function fetchOrderDetail(code: string, signal?: AbortSignal): Promise<OrderDetail> {
  if (isMockApiEnabled()) {
    const detail = getMockOrderDetail(code)
    if (!detail) {
      throw new ApiError('Order not found', 404, 'order_not_found')
    }
    return detail
  }

  const response = await apiClient.get<OrderDetail>(`/orders/${encodeURIComponent(code)}`, {
    signal,
  })
  return response.data
}

export async function cancelMyOrder(code: string): Promise<OrderDetail> {
  if (isMockApiEnabled()) {
    const existing = getMockOrderDetail(code)
    return {
      ...(existing ?? {
        code: code.trim().toUpperCase(),
        total: 0,
        created_at: new Date().toISOString(),
      }),
      status: 'cancelled',
      payment: { status: 'expired', checkout_url: null, paid_at: null },
    }
  }

  const response = await apiClient.post<OrderDetail>(
    `/orders/${encodeURIComponent(code)}/cancel`,
    {},
  )
  return response.data
}
