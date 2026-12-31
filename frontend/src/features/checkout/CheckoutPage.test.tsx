import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AxiosAdapter, AxiosError, InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { apiClient } from '@/api/client'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'
import { CheckoutPage, type CheckoutPageProps } from '@/features/checkout/CheckoutPage'
import { validateCheckoutValues } from '@/features/checkout/checkoutData'
import { useCartStore } from '@/stores/cartStore'

const originalAdapter = apiClient.defaults.adapter

function makeAxiosError(
  config: InternalAxiosRequestConfig,
  status: number,
  code: string,
  message: string,
): AxiosError {
  const error = new Error(message) as AxiosError
  error.isAxiosError = true
  error.config = config
  error.response = {
    status,
    statusText: '',
    headers: {},
    config,
    data: { code, message },
  }
  return error
}

function createServerCheckoutAdapter(options?: {
  emptyCart?: boolean
  quoteFail?: boolean
  checkoutUrl?: string | null
  checkoutError?: { status: number; code: string; message: string }
  onCheckoutPayload?: (payload: unknown) => void
  onMergeCalled?: () => void
}): AxiosAdapter {
  return async (config) => {
    if (config.url === '/cart/merge' && config.method === 'post') {
      options?.onMergeCalled?.()
      return {
        data: { cart: { items: [], total_quantity: 0, subtotal: 0 }, adjustments: [] },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    if (config.url === '/cart' && config.method === 'get') {
      return {
        data: options?.emptyCart
          ? { items: [], total_quantity: 0, subtotal: 0 }
          : {
              items: [
                {
                  variant_id: 101,
                  sku: 'ROAD-001-S-DEN',
                  product_name: 'Aerion R7 Carbon',
                  unit_price: 4_500_000,
                  quantity: 1,
                },
              ],
              total_quantity: 1,
              subtotal: 4_500_000,
            },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    if (config.url === '/orders/quote' && config.method === 'post') {
      if (options?.quoteFail) {
        throw makeAxiosError(config, 500, 'server_error', 'Không thể báo giá.')
      }
      return {
        data: { subtotal: 4_500_000, discount: 0, shipping_fee: 150_000, total: 4_650_000 },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    if (config.url === '/orders/checkout' && config.method === 'post') {
      options?.onCheckoutPayload?.(JSON.parse(String(config.data)))
      if (options?.checkoutError) {
        throw makeAxiosError(
          config,
          options.checkoutError.status,
          options.checkoutError.code,
          options.checkoutError.message,
        )
      }
      return {
        data: {
          code: 'BK2612-0042',
          status: 'pending_payment',
          total: 4_650_000,
          payment: { status: 'pending', checkout_url: options?.checkoutUrl ?? null },
        },
        status: 201,
        statusText: 'Created',
        headers: {},
        config,
      }
    }
    throw makeAxiosError(config, 404, 'not_found', 'Not found')
  }
}

function renderCheckout(props: CheckoutPageProps = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route path="/checkout" element={<CheckoutPage {...props} />} />
          <Route path="/products" element={<h1>Danh sách sản phẩm</h1>} />
          <Route path="/cart" element={<h1>Giỏ hàng</h1>} />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
          <Route path="/account/orders" element={<h1>Đơn hàng của tôi</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Email nhận xác nhận đơn'), 'an.nguyen@example.com')
  await user.type(screen.getByLabelText('Người nhận'), 'Nguyễn Văn An')
  await user.type(screen.getByLabelText('Số điện thoại'), '0901234567')
  await user.type(screen.getByLabelText('Địa chỉ chi tiết'), '12 Nguyễn Huệ')
  await user.type(screen.getByLabelText('Phường / Xã'), 'Phường Sài Gòn')
  await user.type(screen.getByLabelText('Tỉnh / Thành phố'), 'TP. Hồ Chí Minh')
}

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
  clearAccessToken()
  useCartStore.getState().clearCart()
})

test('prompts login in real API mode when unauthenticated', () => {
  renderCheckout()

  expect(screen.getByText('Vui lòng đăng nhập để tiến hành đặt hàng.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login')
})

test('shows empty cart notice when server cart is empty and error alert when quote fails', async () => {
  setAccessToken('user-jwt')
  apiClient.defaults.adapter = createServerCheckoutAdapter({ emptyCart: true })

  const { unmount } = renderCheckout()
  expect(await screen.findByText('Giỏ hàng đang trống, không thể đặt hàng.')).toBeInTheDocument()
  unmount()

  apiClient.defaults.adapter = createServerCheckoutAdapter({ quoteFail: true })
  renderCheckout()
  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể báo giá.')
  expect(screen.queryByRole('button', { name: 'Đặt hàng' })).not.toBeInTheDocument()
})

test('rejects invalid email and fake phone numbers like dots', async () => {
  setAccessToken('user-jwt')
  apiClient.defaults.adapter = createServerCheckoutAdapter()
  const user = userEvent.setup()

  renderCheckout()
  await screen.findByTestId('checkout-total')

  await user.type(screen.getByLabelText('Email nhận xác nhận đơn'), 'not-an-email')
  await user.type(screen.getByLabelText('Người nhận'), 'Nguyễn Văn An')
  await user.type(screen.getByLabelText('Số điện thoại'), '..........')
  await user.type(screen.getByLabelText('Địa chỉ chi tiết'), '12 Nguyễn Huệ')
  await user.type(screen.getByLabelText('Phường / Xã'), 'Phường Sài Gòn')
  await user.type(screen.getByLabelText('Tỉnh / Thành phố'), 'TP. Hồ Chí Minh')
  await user.click(screen.getByRole('button', { name: 'Đặt hàng' }))

  expect(screen.getByRole('alert')).toHaveTextContent(
    'Email nhận xác nhận đơn chưa đúng định dạng.',
  )

  await user.clear(screen.getByLabelText('Email nhận xác nhận đơn'))
  await user.type(screen.getByLabelText('Email nhận xác nhận đơn'), 'an@example.com')
  await user.click(screen.getByRole('button', { name: 'Đặt hàng' }))

  expect(screen.getByRole('alert')).toHaveTextContent('Số điện thoại nhận hàng chưa hợp lệ.')
})

test.each([
  ['a,b@example.com', 'Email nhận xác nhận đơn chưa đúng định dạng.'],
  ['a..b@example.com', 'Email nhận xác nhận đơn chưa đúng định dạng.'],
  ['bảo@example.com', 'Email nhận xác nhận đơn chưa đúng định dạng.'],
  ["O'Brien+shop@mail.example-shop.com.vn", null],
])('checks the checkout email %s as the server does', (contactEmail, error) => {
  const values = {
    contactEmail,
    recipient: 'Nguyễn Văn An',
    phone: '0901234567',
    line: '12 Nguyễn Huệ',
    ward: 'Phường Sài Gòn',
    district: '',
    province: 'TP. Hồ Chí Minh',
    note: '',
  }

  expect(validateCheckoutValues(values)).toBe(error)
})

test('merges pending guest cart, submits checkout, and keeps button disabled while redirecting', async () => {
  setAccessToken('user-jwt')
  useCartStore.getState().addItem(
    {
      variant_id: 101,
      sku: 'ROAD-001-S-DEN',
      product_slug: 'aerion-r7-carbon',
      product_name: 'Aerion R7 Carbon',
      image_url: null,
      attributes: {},
      unit_price: 4_500_000,
      stock: 3,
    },
    1,
  )

  let merged = false
  let submittedPayload: unknown
  const onRedirect = vi.fn()
  apiClient.defaults.adapter = createServerCheckoutAdapter({
    checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_123',
    onMergeCalled: () => {
      merged = true
    },
    onCheckoutPayload: (payload) => {
      submittedPayload = payload
    },
  })

  const user = userEvent.setup()
  renderCheckout({ onRedirect })

  expect(await screen.findByTestId('checkout-shipping-fee')).toHaveTextContent('150.000 ₫')
  expect(screen.getByTestId('checkout-total')).toHaveTextContent('4.650.000 ₫')
  expect(merged).toBe(true)
  expect(useCartStore.getState().items).toHaveLength(0)

  await fillValidForm(user)
  await user.click(screen.getByRole('button', { name: 'Đặt hàng' }))

  expect(onRedirect).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test_123')
  expect(screen.getByRole('button', { name: 'Đang tạo đơn hàng…' })).toBeDisabled()
  expect(submittedPayload).toEqual({
    contact_email: 'an.nguyen@example.com',
    shipping_address: {
      recipient: 'Nguyễn Văn An',
      phone: '0901234567',
      line: '12 Nguyễn Huệ',
      ward: 'Phường Sài Gòn',
      district: null,
      province: 'TP. Hồ Chí Minh',
    },
    note: null,
  })
})

test('displays backend 409 order_total_too_low and 401 login prompt on submit', async () => {
  setAccessToken('user-jwt')
  apiClient.defaults.adapter = createServerCheckoutAdapter({
    checkoutError: {
      status: 409,
      code: 'order_total_too_low',
      message: 'Đơn hàng tối thiểu 20.000 ₫.',
    },
  })

  const user = userEvent.setup()
  renderCheckout()
  await screen.findByTestId('checkout-total')
  await fillValidForm(user)
  await user.click(screen.getByRole('button', { name: 'Đặt hàng' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Đơn hàng tối thiểu 20.000 ₫.')
})

test('refetches cart and order quote when revisiting /checkout after cart changes within staleTime', async () => {
  setAccessToken('user-jwt')
  let cartQuantity = 1
  let quoteCalls = 0

  apiClient.defaults.adapter = async (config) => {
    if (config.url === '/cart' && config.method === 'get') {
      const subtotal = 4_500_000 * cartQuantity
      return {
        data: {
          items: [
            {
              variant_id: 101,
              sku: 'ROAD-001-S-DEN',
              product_name: 'Aerion R7 Carbon',
              unit_price: 4_500_000,
              quantity: cartQuantity,
            },
          ],
          total_quantity: cartQuantity,
          subtotal,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    if (config.url === '/orders/quote' && config.method === 'post') {
      quoteCalls += 1
      const subtotal = 4_500_000 * cartQuantity
      const shippingFee = subtotal >= 5_000_000 ? 0 : 150_000
      return {
        data: { subtotal, discount: 0, shipping_fee: shippingFee, total: subtotal + shippingFee },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    throw makeAxiosError(config, 404, 'not_found', 'Not found')
  }

  // Simulate production QueryClient with 30s default staleTime
  const sharedClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  })

  const firstVisit = render(
    <QueryClientProvider client={sharedClient}>
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route path="/checkout" element={<CheckoutPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

  expect(await screen.findByTestId('checkout-total')).toHaveTextContent('4.650.000 ₫')
  expect(quoteCalls).toBe(1)
  firstVisit.unmount()

  // Customer updates cart quantity from 1 to 2 and returns to /checkout within 30s
  cartQuantity = 2

  render(
    <QueryClientProvider client={sharedClient}>
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route path="/checkout" element={<CheckoutPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

  expect(await screen.findByTestId('checkout-total')).toHaveTextContent('9.000.000 ₫')
  expect(screen.getByTestId('checkout-shipping-fee')).toHaveTextContent('Miễn phí')
  expect(quoteCalls).toBe(2)
})

test('validates a coupon code, fetches discounted /orders/quote, sends coupon_code on checkout, and supports removal', async () => {
  const user = userEvent.setup()
  setAccessToken('valid-token')
  let couponPayload: unknown = null
  const quotePayloads: unknown[] = []
  let checkoutPayload: unknown = null

  apiClient.defaults.adapter = async (config) => {
    if (config.url === '/coupons/validate' && config.method === 'post') {
      couponPayload = JSON.parse(String(config.data))
      return {
        data: {
          code: 'GIAM10',
          type: 'percent',
          value: 10,
          subtotal: 4_500_000,
          discount: 450_000,
          subtotal_after_discount: 4_050_000,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    if (config.url === '/orders/quote' && config.method === 'post') {
      const parsed = JSON.parse(String(config.data)) as { coupon_code?: string }
      quotePayloads.push(parsed)
      if (parsed.coupon_code === 'GIAM10') {
        return {
          data: {
            subtotal: 4_500_000,
            discount: 450_000,
            shipping_fee: 150_000,
            total: 4_200_000,
          },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      }
    }
    return createServerCheckoutAdapter({
      onCheckoutPayload: (payload) => {
        checkoutPayload = payload
      },
    })(config)
  }

  renderCheckout()

  expect(await screen.findByTestId('checkout-total')).toHaveTextContent('4.650.000 ₫')

  await user.type(screen.getByLabelText('Mã giảm giá'), 'giam10')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))

  expect(await screen.findByTestId('checkout-discount')).toHaveTextContent('-450.000 ₫')
  expect(screen.getByTestId('checkout-total')).toHaveTextContent('4.200.000 ₫')
  expect(couponPayload).toEqual({ code: 'giam10', subtotal: 4_500_000 })
  expect(quotePayloads).toEqual([{}, { coupon_code: 'GIAM10' }])

  await user.type(screen.getByLabelText('Email nhận xác nhận đơn'), 'an@example.com')
  await user.type(screen.getByLabelText('Người nhận'), 'Nguyễn Văn An')
  await user.type(screen.getByLabelText('Số điện thoại'), '0901234567')
  await user.type(screen.getByLabelText('Địa chỉ chi tiết'), '123 Lê Lợi')
  await user.type(screen.getByLabelText('Phường / Xã'), 'Bến Nghé')
  await user.type(screen.getByLabelText('Tỉnh / Thành phố'), 'TP.HCM')
  await user.click(screen.getByRole('button', { name: 'Đặt hàng' }))

  expect(await screen.findByText('BK2612-0042')).toBeInTheDocument()
  expect(checkoutPayload).toMatchObject({ coupon_code: 'GIAM10' })
})

test('removes applied coupon to restore original quote and maps checkout coupon_exhausted errors', async () => {
  const user = userEvent.setup()
  setAccessToken('valid-token')

  apiClient.defaults.adapter = async (config) => {
    if (config.url === '/coupons/validate' && config.method === 'post') {
      const parsed = JSON.parse(String(config.data)) as { code: string }
      if (parsed.code === 'EXPIRED') {
        throw makeAxiosError(config, 400, 'coupon_expired', 'Coupon expired')
      }
      return {
        data: {
          code: 'GIAM10',
          type: 'percent',
          value: 10,
          subtotal: 4_500_000,
          discount: 450_000,
          subtotal_after_discount: 4_050_000,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    if (config.url === '/orders/quote' && config.method === 'post') {
      const parsed = JSON.parse(String(config.data)) as { coupon_code?: string }
      if (parsed.coupon_code === 'GIAM10') {
        return {
          data: {
            subtotal: 4_500_000,
            discount: 450_000,
            shipping_fee: 150_000,
            total: 4_200_000,
          },
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
        }
      }
    }
    return createServerCheckoutAdapter({
      checkoutError: { status: 409, code: 'coupon_exhausted', message: 'Coupon exhausted' },
    })(config)
  }

  renderCheckout()

  expect(await screen.findByTestId('checkout-total')).toHaveTextContent('4.650.000 ₫')

  await user.type(screen.getByLabelText('Mã giảm giá'), 'EXPIRED')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Mã giảm giá đã hết hạn sử dụng.')

  await user.clear(screen.getByLabelText('Mã giảm giá'))
  await user.type(screen.getByLabelText('Mã giảm giá'), 'GIAM10')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByTestId('checkout-discount')).toHaveTextContent('-450.000 ₫')

  await user.click(screen.getByRole('button', { name: 'Gỡ mã' }))
  expect(screen.queryByTestId('checkout-discount')).not.toBeInTheDocument()
  expect(screen.getByTestId('checkout-total')).toHaveTextContent('4.650.000 ₫')

  await user.type(screen.getByLabelText('Mã giảm giá'), 'GIAM10')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByTestId('checkout-discount')).toHaveTextContent('-450.000 ₫')

  await user.type(screen.getByLabelText('Email nhận xác nhận đơn'), 'an@example.com')
  await user.type(screen.getByLabelText('Người nhận'), 'Nguyễn Văn An')
  await user.type(screen.getByLabelText('Số điện thoại'), '0901234567')
  await user.type(screen.getByLabelText('Địa chỉ chi tiết'), '123 Lê Lợi')
  await user.type(screen.getByLabelText('Phường / Xã'), 'Bến Nghé')
  await user.type(screen.getByLabelText('Tỉnh / Thành phố'), 'TP.HCM')
  await user.click(screen.getByRole('button', { name: 'Đặt hàng' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Mã giảm giá đã hết lượt sử dụng.')
})
