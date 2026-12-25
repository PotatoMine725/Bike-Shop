import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { ApiError, apiClient } from '@/api/client'
import { CheckoutCancelPage } from '@/features/checkout/CheckoutCancelPage'
import { CheckoutSuccessPage } from '@/features/checkout/CheckoutSuccessPage'
import {
  cancelPendingOrder,
  fetchOrderStatus,
  isSafeStripeCheckoutUrl,
  type OrderPaymentStatusView,
} from '@/features/checkout/stripeOrderApi'
import { useAuthStore } from '@/stores/authStore'

function createTestClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
}

function renderSuccess(url: string) {
  return render(
    <QueryClientProvider client={createTestClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route
            path="/checkout/success"
            element={<CheckoutSuccessPage pollIntervalMs={5} maxPollAttempts={2} />}
          />
          <Route path="/account/orders" element={<h1>Đơn hàng của tôi</h1>} />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function renderCancel(url: string) {
  return render(
    <QueryClientProvider client={createTestClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/checkout/cancel" element={<CheckoutCancelPage />} />
          <Route path="/account/orders" element={<h1>Đơn hàng của tôi</h1>} />
          <Route path="/cart" element={<h1>Giỏ hàng</h1>} />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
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

test('stripeOrderApi defaults to real apiClient and supports mock mode when enabled', async () => {
  const realOrder: OrderPaymentStatusView = {
    code: 'BK2612-REAL',
    status: 'pending_payment',
    total: 12_000_000,
    payment: { status: 'pending', checkout_url: 'https://checkout.stripe.com/c/pay/1', paid_at: null },
  }
  const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: realOrder })
  const postSpy = vi
    .spyOn(apiClient, 'post')
    .mockResolvedValueOnce({ data: { ...realOrder, status: 'cancelled' } })

  expect(await fetchOrderStatus('BK2612-REAL')).toEqual(realOrder)
  expect(getSpy).toHaveBeenCalledWith('/orders/BK2612-REAL', { signal: undefined })

  expect((await cancelPendingOrder('BK2612-REAL')).status).toBe('cancelled')
  expect(postSpy).toHaveBeenCalledWith('/orders/BK2612-REAL/cancel', {})

  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const mockOrder = await fetchOrderStatus('BK2612-PENDING')
  expect(mockOrder.status).toBe('pending_payment')
  expect(getSpy).toHaveBeenCalledTimes(1)
})

test('stripeOrderApi propagates 401 ApiError and validates Stripe checkout URLs', async () => {
  vi.spyOn(apiClient, 'get').mockRejectedValueOnce(new ApiError('Unauthorized', 401, 'unauthorized'))
  await expect(fetchOrderStatus('BK2612-401')).rejects.toMatchObject({ status: 401 })

  expect(isSafeStripeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_test_1')).toBe(true)
  expect(isSafeStripeCheckoutUrl('http://checkout.stripe.com/c/pay/cs_test_1')).toBe(false)
  expect(isSafeStripeCheckoutUrl('https://evil.example/c/pay/cs_test_1')).toBe(false)
  expect(isSafeStripeCheckoutUrl('javascript:alert(1)')).toBe(false)
  expect(isSafeStripeCheckoutUrl(null)).toBe(false)
})

test('polls order status on /checkout/success and shows paid confirmation only when status is paid', async () => {
  const getSpy = vi
    .spyOn(apiClient, 'get')
    .mockResolvedValueOnce({
      data: {
        code: 'BK2612-0042',
        status: 'pending_payment',
        total: 38_500_000,
        payment: { status: 'pending', checkout_url: 'https://checkout.stripe.com/pay/cs_1', paid_at: null },
      } satisfies OrderPaymentStatusView,
    })
    .mockResolvedValueOnce({
      data: {
        code: 'BK2612-0042',
        status: 'paid',
        total: 38_500_000,
        payment: { status: 'paid', checkout_url: null, paid_at: '2026-12-26T03:15:00Z' },
      } satisfies OrderPaymentStatusView,
    })

  renderSuccess('/checkout/success?code=BK2612-0042')

  expect(await screen.findByText('Thanh toán thành công')).toBeInTheDocument()
  expect(screen.getByText('BK2612-0042')).toBeInTheDocument()
  expect(screen.getByText('38.500.000 ₫')).toBeInTheDocument()
  expect(getSpy).toHaveBeenCalledTimes(2)
})

test('does not claim paid when webhook is slow and lets user re-check status', async () => {
  vi.spyOn(apiClient, 'get')
    .mockResolvedValueOnce({
      data: {
        code: 'BK2612-0042',
        status: 'pending_payment',
        total: 38_500_000,
        payment: { status: 'pending', checkout_url: null, paid_at: null },
      } satisfies OrderPaymentStatusView,
    })
    .mockResolvedValueOnce({
      data: {
        code: 'BK2612-0042',
        status: 'pending_payment',
        total: 38_500_000,
        payment: { status: 'pending', checkout_url: null, paid_at: null },
      } satisfies OrderPaymentStatusView,
    })
    .mockResolvedValueOnce({
      data: {
        code: 'BK2612-0042',
        status: 'paid',
        total: 38_500_000,
        payment: { status: 'paid', checkout_url: null, paid_at: '2026-12-26T03:16:00Z' },
      } satisfies OrderPaymentStatusView,
    })

  const user = userEvent.setup()
  renderSuccess('/checkout/success?code=BK2612-0042')

  expect(await screen.findByText('Đang chờ hệ thống xác nhận thanh toán')).toBeInTheDocument()
  expect(screen.queryByText('Thanh toán thành công')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Kiểm tra lại trạng thái' }))
  expect(await screen.findByText('Thanh toán thành công')).toBeInTheDocument()
})

test('shows missing-code message on /checkout/success when code param is absent', () => {
  const getSpy = vi.spyOn(apiClient, 'get')
  renderSuccess('/checkout/success')

  expect(screen.getByText('Không tìm thấy mã đơn hàng trong đường dẫn.')).toBeInTheDocument()
  expect(getSpy).not.toHaveBeenCalled()
})

test('shows safe Stripe payment link and cancel button on /checkout/cancel', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: {
      code: 'BK2612-0042',
      status: 'pending_payment',
      total: 38_500_000,
      expires_at: '2026-12-26T10:45:00Z',
      payment: {
        status: 'pending',
        checkout_url: 'https://checkout.stripe.com/c/pay/cs_test_continue',
        paid_at: null,
      },
    } satisfies OrderPaymentStatusView,
  })

  const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
    data: {
      code: 'BK2612-0042',
      status: 'cancelled',
      total: 38_500_000,
      payment: { status: 'expired', checkout_url: null, paid_at: null },
    } satisfies OrderPaymentStatusView,
  })

  const user = userEvent.setup()
  renderCancel('/checkout/cancel?code=BK2612-0042')

  const continueLink = await screen.findByRole('link', { name: 'Thanh toán tiếp' })
  expect(continueLink).toHaveAttribute('href', 'https://checkout.stripe.com/c/pay/cs_test_continue')
  expect(screen.getByText(/Đơn hàng của bạn vẫn đang được giữ đến \d{2}:\d{2}/)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Huỷ đơn hàng' }))
  expect(postSpy).toHaveBeenCalledWith('/orders/BK2612-0042/cancel', {})
  expect(await screen.findByText('Đơn hàng đã được huỷ.')).toBeInTheDocument()
})

test('hides continue payment link when checkout_url is not a Stripe origin', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: {
      code: 'BK2612-0042',
      status: 'pending_payment',
      total: 38_500_000,
      payment: {
        status: 'pending',
        checkout_url: 'https://evil.example/c/pay/fake',
        paid_at: null,
      },
    } satisfies OrderPaymentStatusView,
  })

  renderCancel('/checkout/cancel?code=BK2612-0042')

  expect(await screen.findByRole('button', { name: 'Huỷ đơn hàng' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Thanh toán tiếp' })).not.toBeInTheDocument()
})

test('hides cancel button and shows refund notice for refunded orders on /checkout/cancel', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: {
      code: 'BK2612-REFUND',
      status: 'refunded',
      total: 38_500_000,
      payment: { status: 'refunded', checkout_url: null, paid_at: '2026-12-23T08:00:00Z' },
    } satisfies OrderPaymentStatusView,
  })

  renderCancel('/checkout/cancel?code=BK2612-REFUND')

  expect(
    await screen.findByText('Đơn hàng này đang được hoàn tiền hoặc đã hoàn tiền.'),
  ).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Huỷ đơn hàng' })).not.toBeInTheDocument()
})

test('treats processing/shipping/delivered orders as paid on /checkout/success', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: {
      code: 'BK2612-0042',
      status: 'processing',
      total: 38_500_000,
      payment: { status: 'paid', checkout_url: null, paid_at: '2026-12-26T03:20:00Z' },
    } satisfies OrderPaymentStatusView,
  })

  renderSuccess('/checkout/success?code=BK2612-0042')
  expect(await screen.findByText('Thanh toán thành công')).toBeInTheDocument()
})

test('refetches order status when cancel returns 409 conflict', async () => {
  const getSpy = vi
    .spyOn(apiClient, 'get')
    .mockResolvedValueOnce({
      data: {
        code: 'BK2612-0042',
        status: 'pending_payment',
        total: 38_500_000,
        payment: { status: 'pending', checkout_url: 'https://checkout.stripe.com/c/pay/1', paid_at: null },
      } satisfies OrderPaymentStatusView,
    })
    .mockResolvedValueOnce({
      data: {
        code: 'BK2612-0042',
        status: 'paid',
        total: 38_500_000,
        payment: { status: 'paid', checkout_url: null, paid_at: '2026-12-26T03:25:00Z' },
      } satisfies OrderPaymentStatusView,
    })

  vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
    new ApiError('Order already paid', 409, 'order_already_paid'),
  )

  const user = userEvent.setup()
  renderCancel('/checkout/cancel?code=BK2612-0042')

  await user.click(await screen.findByRole('button', { name: 'Huỷ đơn hàng' }))
  expect(
    await screen.findByText('Đơn hàng này đã được thanh toán thành công trước đó.'),
  ).toBeInTheDocument()
  expect(getSpy).toHaveBeenCalledTimes(2)
})

test('prompts login on 401 unauthorized response', async () => {
  vi.spyOn(apiClient, 'get').mockRejectedValueOnce(
    new ApiError('Unauthorized', 401, 'unauthorized'),
  )
  renderSuccess('/checkout/success?code=BK2612-0042')

  expect(
    await screen.findByText('Vui lòng đăng nhập để xem trạng thái đơn hàng này.'),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login')
})
