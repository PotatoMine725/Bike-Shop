import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AxiosAdapter, AxiosError, InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { apiClient } from '@/api/client'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'
import { ProductDetailPage } from '@/features/catalog/ProductDetailPage'
import { getMockProductDetail } from '@/features/catalog/productDetailData'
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

function createDetailAdapter(): AxiosAdapter {
  return async (config) => {
    const slug = (config.url ?? '').replace('/products/', '')
    const product = getMockProductDetail(decodeURIComponent(slug))
    if (!product) {
      throw makeAxiosError(config, 404, 'product_not_found', 'Không tìm thấy sản phẩm')
    }
    return { data: product, status: 200, statusText: 'OK', headers: {}, config }
  }
}

function renderDetail(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/products/:slug" element={<ProductDetailPage />} />
          <Route path="/products" element={<h1>Danh sách sản phẩm</h1>} />
          <Route path="/cart" element={<h1>Giỏ hàng</h1>} />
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

test('loads detail from real API and updates SKU, price, and stock when changing color and size', async () => {
  apiClient.defaults.adapter = createDetailAdapter()
  const user = userEvent.setup()

  renderDetail('/products/aerion-r7-carbon')

  expect(screen.getByRole('heading', { level: 1, name: 'Chi tiết sản phẩm' })).toBeInTheDocument()
  expect(
    await screen.findByRole('heading', { level: 2, name: 'Aerion R7 Carbon' }),
  ).toBeInTheDocument()
  expect(screen.getByText('ROAD-001-S-DEN')).toBeInTheDocument()
  expect(screen.getByText('38.500.000 ₫')).toBeInTheDocument()
  expect(screen.getByText('Carbon T800')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Đỏ cam' }))
  await user.click(screen.getByRole('button', { name: 'M' }))

  expect(screen.getByText('ROAD-001-M-DOCAM')).toBeInTheDocument()
  expect(screen.getByText('39.500.000 ₫')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Thêm vào giỏ hàng' })).toBeEnabled()
})

test('disables add-to-cart button when selected variant is out of stock', async () => {
  apiClient.defaults.adapter = createDetailAdapter()
  const user = userEvent.setup()

  renderDetail('/products/aerion-r7-carbon')
  await screen.findByRole('heading', { level: 2, name: 'Aerion R7 Carbon' })

  await user.click(screen.getByRole('button', { name: 'Đen' }))
  await user.click(screen.getByRole('button', { name: 'L' }))

  expect(screen.getByText('ROAD-001-L-DEN')).toBeInTheDocument()
  expect(screen.getByText('Biến thể này tạm hết hàng.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Thêm vào giỏ hàng' })).toBeDisabled()
})

test('recommends frame size consistently with FRAME_SIZE_GUIDE', async () => {
  apiClient.defaults.adapter = createDetailAdapter()
  const user = userEvent.setup()

  renderDetail('/products/aerion-r7-carbon')
  await screen.findByRole('heading', { level: 2, name: 'Aerion R7 Carbon' })

  const heightInput = screen.getByLabelText('Chiều cao của bạn (cm)')
  await user.clear(heightInput)
  await user.type(heightInput, '174')
  expect(screen.getByTestId('size-recommendation')).toHaveTextContent('Gợi ý cỡ khung: M')

  await user.clear(heightInput)
  await user.type(heightInput, '145')
  expect(screen.getByTestId('size-recommendation')).toHaveTextContent(
    'Nhập chiều cao từ 150 đến 200 cm để xem cỡ khung phù hợp.',
  )
})

test('adds to cartStore for guest and reports limit reached when already at max stock', async () => {
  apiClient.defaults.adapter = createDetailAdapter()
  const user = userEvent.setup()

  renderDetail('/products/aerion-r7-carbon')
  await screen.findByRole('heading', { level: 2, name: 'Aerion R7 Carbon' })

  await user.click(screen.getByRole('button', { name: 'Đỏ cam' }))
  await user.click(screen.getByRole('button', { name: 'L' }))
  await user.click(screen.getByRole('button', { name: 'Thêm vào giỏ hàng' }))

  expect(screen.getByText(/Đã thêm vào giỏ hàng/i)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Xem giỏ hàng' })).toHaveAttribute('href', '/cart')
  expect(useCartStore.getState().items).toHaveLength(1)
  expect(useCartStore.getState().items[0]).toMatchObject({ variant_id: 106, quantity: 1 })

  await user.click(screen.getByRole('button', { name: 'Thêm vào giỏ hàng' }))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Đã đạt số lượng tối đa có thể thêm cho biến thể này.',
  )
})

test('calls POST /api/cart/items when authenticated and displays backend 409 error', async () => {
  setAccessToken('valid-jwt')
  const postedBodies: unknown[] = []
  const baseAdapter = createDetailAdapter()
  apiClient.defaults.adapter = async (config) => {
    if (config.url === '/cart/items' && config.method === 'post') {
      postedBodies.push(JSON.parse(String(config.data)))
      if (postedBodies.length === 1) {
        return { data: { items: [], total_quantity: 1, subtotal: 38_500_000 }, status: 200, statusText: 'OK', headers: {}, config }
      }
      throw makeAxiosError(config, 409, 'insufficient_stock', 'Số lượng vượt quá tồn kho hiện có.')
    }
    return baseAdapter(config)
  }

  const user = userEvent.setup()
  renderDetail('/products/aerion-r7-carbon')
  await screen.findByRole('heading', { level: 2, name: 'Aerion R7 Carbon' })

  await user.click(screen.getByRole('button', { name: 'Thêm vào giỏ hàng' }))
  expect(await screen.findByText(/Đã thêm vào giỏ hàng/i)).toBeInTheDocument()
  expect(postedBodies[0]).toEqual({ variant_id: 101, quantity: 1 })
  expect(useCartStore.getState().items).toHaveLength(0)

  await user.click(screen.getByRole('button', { name: 'Thêm vào giỏ hàng' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Số lượng vượt quá tồn kho hiện có.')
})

test('shows not-found for 404 and retryable error alert for 500', async () => {
  apiClient.defaults.adapter = createDetailAdapter()
  const { unmount } = renderDetail('/products/khong-ton-tai-slug')

  expect(await screen.findByText('Không tìm thấy sản phẩm bạn yêu cầu.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Quay lại danh sách sản phẩm' })).toHaveAttribute(
    'href',
    '/products',
  )
  unmount()

  let calls = 0
  const baseAdapter = createDetailAdapter()
  apiClient.defaults.adapter = async (config) => {
    calls += 1
    if (calls === 1) {
      throw makeAxiosError(config, 500, 'server_error', 'Không thể tải thông tin sản phẩm.')
    }
    return baseAdapter(config)
  }

  const user = userEvent.setup()
  renderDetail('/products/aerion-r7-carbon')

  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải thông tin sản phẩm.')
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(
    await screen.findByRole('heading', { level: 2, name: 'Aerion R7 Carbon' }),
  ).toBeInTheDocument()
})
