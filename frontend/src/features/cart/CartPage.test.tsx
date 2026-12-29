import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AxiosAdapter, AxiosError, InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { apiClient } from '@/api/client'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'
import { CartPage } from '@/features/cart/CartPage'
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

function renderCart() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/cart']}>
        <Routes>
          <Route path="/cart" element={<CartPage />} />
          <Route path="/products" element={<h1>Danh sách sản phẩm</h1>} />
          <Route path="/checkout" element={<h1>Thanh toán</h1>} />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
  clearAccessToken()
  useCartStore.getState().clearCart()
})

test('renders empty guest cart with link to /products', () => {
  renderCart()

  expect(screen.getByRole('heading', { level: 1, name: 'Giỏ hàng' })).toBeInTheDocument()
  expect(screen.getByText('Giỏ hàng của bạn đang trống.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Tiếp tục mua sắm' })).toHaveAttribute('href', '/products')
})

test('updates guest cart via cartStore and navigates to /checkout', async () => {
  useCartStore.getState().addItem(
    {
      variant_id: 101,
      sku: 'ROAD-001-S-DEN',
      product_slug: 'aerion-r7-carbon',
      product_name: 'Aerion R7 Carbon',
      image_url: null,
      attributes: { color: 'Đen', size: 'S' },
      unit_price: 38_500_000,
      stock: 2,
    },
    1,
  )

  const user = userEvent.setup()
  renderCart()

  expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('38.500.000 ₫')

  await user.click(screen.getByRole('button', { name: 'Tăng số lượng Aerion R7 Carbon' }))
  expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('77.000.000 ₫')
  expect(screen.getByRole('button', { name: 'Tăng số lượng Aerion R7 Carbon' })).toBeDisabled()

  await user.click(screen.getByRole('button', { name: 'Tiến hành đặt hàng' }))
  expect(screen.getByRole('heading', { level: 1, name: 'Thanh toán' })).toBeInTheDocument()
})

test('merges guest cart on server, clears cartStore only after 200, and shows adjustments', async () => {
  setAccessToken('user-jwt')
  useCartStore.getState().addItem(
    {
      variant_id: 101,
      sku: 'ROAD-001-S-DEN',
      product_slug: 'aerion-r7-carbon',
      product_name: 'Aerion R7 Carbon',
      image_url: null,
      attributes: { color: 'Đen', size: 'S' },
      unit_price: 38_500_000,
      stock: 3,
    },
    2,
  )

  let mergePayload: unknown
  const adapter: AxiosAdapter = async (config) => {
    if (config.url === '/cart/merge' && config.method === 'post') {
      mergePayload = JSON.parse(String(config.data))
      return {
        data: {
          cart: {
            items: [
              {
                id: 15,
                variant_id: 101,
                sku: 'ROAD-001-S-DEN',
                attributes: { color: 'Đen', size: 'S' },
                product_slug: 'aerion-r7-carbon',
                product_name: 'Aerion R7 Carbon',
                image_url: null,
                unit_price: 38_500_000,
                compare_at_price: null,
                quantity: 1,
                stock: 1,
                line_total: 38_500_000,
                status: 'ok',
              },
              {
                id: 16,
                variant_id: 103,
                sku: 'ROAD-001-L-DEN',
                attributes: { color: 'Đen', size: 'L' },
                product_slug: 'aerion-r7-carbon',
                product_name: 'Aerion R7 Carbon L',
                image_url: null,
                unit_price: 38_500_000,
                compare_at_price: null,
                quantity: 1,
                stock: 0,
                line_total: 38_500_000,
                status: 'out_of_stock',
              },
            ],
            total_quantity: 2,
            subtotal: 38_500_000,
          },
          adjustments: [{ variant_id: 101, requested: 2, quantity: 1, reason: 'quantity_reduced' }],
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    throw makeAxiosError(config, 404, 'not_found', 'Not found')
  }
  apiClient.defaults.adapter = adapter

  renderCart()

  expect(await screen.findByText(/Một số sản phẩm đã được điều chỉnh/i)).toBeInTheDocument()
  expect(mergePayload).toEqual({ items: [{ variant_id: 101, quantity: 2 }] })
  expect(useCartStore.getState().items).toHaveLength(0)
  expect(screen.getByTestId('cart-subtotal')).toHaveTextContent('38.500.000 ₫')
  expect(screen.getByRole('button', { name: 'Tiến hành đặt hàng' })).toBeDisabled()
})

test('preserves guest cart in cartStore when server merge fails', async () => {
  setAccessToken('user-jwt')
  useCartStore.getState().addItem(
    {
      variant_id: 101,
      sku: 'ROAD-001-S-DEN',
      product_slug: 'aerion-r7-carbon',
      product_name: 'Aerion R7 Carbon',
      image_url: null,
      attributes: { color: 'Đen', size: 'S' },
      unit_price: 38_500_000,
      stock: 3,
    },
    1,
  )

  apiClient.defaults.adapter = async (config) => {
    throw makeAxiosError(config, 500, 'server_error', 'Không thể gộp giỏ hàng.')
  }

  renderCart()

  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể gộp giỏ hàng.')
  expect(useCartStore.getState().items).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
})

test('refetches GET /api/cart and shows backend message when PATCH returns 409', async () => {
  setAccessToken('user-jwt')
  let getCalls = 0
  apiClient.defaults.adapter = async (config) => {
    if (config.url === '/cart' && config.method === 'get') {
      getCalls += 1
      return {
        data: {
          items: [
            {
              id: 15,
              variant_id: 101,
              sku: 'ROAD-001-S-DEN',
              attributes: { color: 'Đen', size: 'S' },
              product_slug: 'aerion-r7-carbon',
              product_name: 'Aerion R7 Carbon',
              image_url: null,
              unit_price: 38_500_000,
              compare_at_price: null,
              quantity: 1,
              stock: 3,
              line_total: 38_500_000,
              status: 'ok',
            },
          ],
          total_quantity: 1,
          subtotal: 38_500_000,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }
    if (config.url === '/cart/items/15' && config.method === 'patch') {
      throw makeAxiosError(config, 409, 'insufficient_stock', 'Tồn kho vừa thay đổi.')
    }
    throw makeAxiosError(config, 404, 'not_found', 'Not found')
  }

  const user = userEvent.setup()
  renderCart()

  await user.click(await screen.findByRole('button', { name: 'Tăng số lượng Aerion R7 Carbon' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Tồn kho vừa thay đổi.')
  expect(getCalls).toBe(2)
})

test('prompts login when server cart returns 401', async () => {
  setAccessToken('expired-jwt')
  apiClient.defaults.adapter = async (config) => {
    throw makeAxiosError(config, 401, 'unauthorized', 'Token expired')
  }

  renderCart()

  expect(
    await screen.findByText(
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để xem giỏ hàng tài khoản.',
    ),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login')
})
