import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { ApiError, apiClient } from '@/api/client'
import { MyOrdersPage } from '@/features/orders/MyOrdersPage'
import {
  cancelMyOrder,
  fetchMyOrders,
  fetchOrderDetail,
  isSafeStripeCheckoutUrl,
  type OrderDetail,
  type OrderListResponse,
} from '@/features/orders/ordersApi'
import { useAuthStore } from '@/stores/authStore'

function createTestClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
}

function renderOrdersPage(initialUrl = '/account/orders') {
  return render(
    <QueryClientProvider client={createTestClient()}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path="/account/orders" element={<MyOrdersPage />} />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
          <Route path="/products" element={<h1>Danh sách sản phẩm</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const samplePendingList: OrderListResponse = {
  items: [
    {
      code: 'BK2612-0042',
      status: 'pending_payment',
      total: 38_500_000,
      item_count: 1,
      created_at: '2026-12-23T08:15:00Z',
    },
    {
      code: 'BK2612-0039',
      status: 'delivered',
      total: 12_900_000,
      item_count: 2,
      created_at: '2026-12-20T10:00:00Z',
    },
  ],
  page: 1,
  page_size: 10,
  total: 2,
}

const samplePendingDetail: OrderDetail = {
  code: 'BK2612-0042',
  status: 'pending_payment',
  subtotal: 39_000_000,
  shipping_fee: 0,
  discount: 500_000,
  total: 38_500_000,
  created_at: '2026-12-23T08:15:00Z',
  shipping_address: {
    recipient: 'Nguyễn Văn An',
    phone: '0901234567',
    line: '12 Nguyễn Huệ',
    ward: 'Phường Sài Gòn',
    district: 'Quận 1',
    province: 'TP. Hồ Chí Minh',
  },
  note: 'Giao giờ hành chính',
  items: [
    {
      product_name: 'Aerion R7 Carbon',
      sku: 'ROAD-001-S-DEN',
      variant_label: 'Đen · S',
      quantity: 1,
      unit_price: 39_000_000,
      line_total: 39_000_000,
    },
  ],
  payment: {
    status: 'pending',
    checkout_url: 'https://checkout.stripe.com/c/pay/cs_test_orders',
    paid_at: null,
  },
}

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  useAuthStore.setState({ accessToken: 'test-token', user: null })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test('ordersApi defaults to real apiClient, supports mock mode, and validates Stripe URLs', async () => {
  const getSpy = vi
    .spyOn(apiClient, 'get')
    .mockResolvedValueOnce({ data: samplePendingList })
    .mockResolvedValueOnce({ data: samplePendingDetail })
  const postSpy = vi
    .spyOn(apiClient, 'post')
    .mockResolvedValueOnce({ data: { ...samplePendingDetail, status: 'cancelled' } })

  expect(await fetchMyOrders({ page: 1, pageSize: 10, status: 'pending_payment' })).toEqual(
    samplePendingList,
  )
  expect(getSpy).toHaveBeenCalledWith('/orders', {
    params: { page: 1, page_size: 10, status: 'pending_payment' },
    signal: undefined,
  })

  expect(await fetchOrderDetail('BK2612-0042')).toEqual(samplePendingDetail)
  expect(getSpy).toHaveBeenCalledWith('/orders/BK2612-0042', { signal: undefined })

  expect((await cancelMyOrder('BK2612-0042')).status).toBe('cancelled')
  expect(postSpy).toHaveBeenCalledWith('/orders/BK2612-0042/cancel', {})

  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const mockList = await fetchMyOrders({ page: 1, pageSize: 10 })
  expect(mockList.items.length).toBeGreaterThan(0)
  expect(getSpy).toHaveBeenCalledTimes(2)

  expect(isSafeStripeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_1')).toBe(true)
  expect(isSafeStripeCheckoutUrl('http://checkout.stripe.com/c/pay/cs_1')).toBe(false)
  expect(isSafeStripeCheckoutUrl('https://evil.example/c/pay/cs_1')).toBe(false)
  expect(isSafeStripeCheckoutUrl('javascript:alert(1)')).toBe(false)
})

test('renders order list, filters by status, and loads order detail with safe Stripe link', async () => {
  const getSpy = vi.spyOn(apiClient, 'get').mockImplementation(async (url, config) => {
    if (url === '/orders') {
      const status = (config?.params as { status?: string } | undefined)?.status
      if (status === 'delivered') {
        return {
          data: {
            items: [samplePendingList.items[1]],
            page: 1,
            page_size: 10,
            total: 1,
          } satisfies OrderListResponse,
        }
      }
      return { data: samplePendingList }
    }
    if (url === '/orders/BK2612-0042') {
      return { data: samplePendingDetail }
    }
    throw new Error(`Unexpected GET ${url}`)
  })

  const user = userEvent.setup()
  renderOrdersPage()

  expect(await screen.findByText('BK2612-0042')).toBeInTheDocument()
  expect(screen.getByText('BK2612-0039')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: /BK2612-0042/ }))
  expect(await screen.findByText('Aerion R7 Carbon')).toBeInTheDocument()
  expect(screen.getByText('Nguyễn Văn An')).toBeInTheDocument()
  expect(screen.getByText(/12 Nguyễn Huệ/)).toBeInTheDocument()
  expect(screen.getByText(/ROAD-001-S-DEN/)).toBeInTheDocument()
  expect(screen.getByText('-500.000 ₫')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Đang hoàn tiền' })).toBeInTheDocument()
  const payLink = screen.getByRole('link', { name: 'Thanh toán tiếp' })
  expect(payLink).toHaveAttribute('href', 'https://checkout.stripe.com/c/pay/cs_test_orders')

  await user.click(screen.getByRole('button', { name: 'Đã giao' }))
  expect(await screen.findByText('BK2612-0039')).toBeInTheDocument()
  expect(screen.queryByText('BK2612-0042')).not.toBeInTheDocument()
  expect(getSpy).toHaveBeenCalledWith(
    '/orders',
    expect.objectContaining({ params: expect.objectContaining({ status: 'delivered' }) }),
  )
})

test('hides unsafe checkout_url and cancels pending_payment order', async () => {
  const unsafePending: OrderDetail = {
    ...samplePendingDetail,
    payment: {
      status: 'pending',
      checkout_url: 'https://evil.example/steal',
      paid_at: null,
    },
  }

  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/orders') return { data: samplePendingList }
    if (url === '/orders/BK2612-0042') return { data: unsafePending }
    throw new Error(`Unexpected GET ${url}`)
  })

  const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
    data: { ...unsafePending, status: 'cancelled', payment: { status: 'expired', checkout_url: null, paid_at: null } },
  })

  const user = userEvent.setup()
  renderOrdersPage()

  await user.click(await screen.findByRole('button', { name: /BK2612-0042/ }))
  expect(await screen.findByRole('button', { name: 'Huỷ đơn hàng' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Thanh toán tiếp' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Huỷ đơn hàng' }))
  expect(postSpy).toHaveBeenCalledWith('/orders/BK2612-0042/cancel', {})
  expect(await screen.findByText('Đơn hàng đã được huỷ.')).toBeInTheDocument()
})

test('refetches order detail when cancel returns 409 conflict', async () => {
  let detailCalls = 0
  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/orders') return { data: samplePendingList }
    if (url === '/orders/BK2612-0042') {
      detailCalls += 1
      if (detailCalls === 1) return { data: samplePendingDetail }
      return {
        data: {
          ...samplePendingDetail,
          status: 'paid',
          payment: { status: 'paid', checkout_url: null, paid_at: '2026-12-23T08:20:00Z' },
        } satisfies OrderDetail,
      }
    }
    throw new Error(`Unexpected GET ${url}`)
  })

  vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
    new ApiError('Order already paid', 409, 'order_already_paid'),
  )

  const user = userEvent.setup()
  renderOrdersPage()

  await user.click(await screen.findByRole('button', { name: /BK2612-0042/ }))
  await user.click(await screen.findByRole('button', { name: 'Huỷ đơn hàng' }))

  expect(await screen.findByText('Đơn hàng đã được cập nhật trạng thái mới nhất.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Huỷ đơn hàng' })).not.toBeInTheDocument()
  expect(detailCalls).toBeGreaterThanOrEqual(2)
})

test('prompts login on 401 unauthorized response and shows empty state when user has no orders', async () => {
  vi.spyOn(apiClient, 'get').mockRejectedValueOnce(
    new ApiError('Unauthorized', 401, 'unauthorized'),
  )

  const { unmount } = renderOrdersPage()
  expect(
    await screen.findByText('Vui lòng đăng nhập để xem lịch sử đơn hàng của bạn.'),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login')
  unmount()

  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: { items: [], page: 1, page_size: 10, total: 0 } satisfies OrderListResponse,
  })
  renderOrdersPage()
  expect(await screen.findByText('Bạn chưa có đơn hàng nào.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Khám phá sản phẩm' })).toHaveAttribute('href', '/products')
})
