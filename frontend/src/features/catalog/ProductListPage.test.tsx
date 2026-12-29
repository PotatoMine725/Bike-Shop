import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AxiosAdapter, AxiosError, InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'

import { apiClient } from '@/api/client'
import {
  filterMockProducts,
  MOCK_BRANDS,
  MOCK_CATEGORIES,
} from '@/features/catalog/catalogData'
import { ProductListPage } from '@/features/catalog/ProductListPage'
import { parseProductFilters } from '@/features/catalog/useProductList'

const originalAdapter = apiClient.defaults.adapter

function makeAxiosError(
  config: InternalAxiosRequestConfig,
  status: number,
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
    data: { code: 'server_error', message },
  }
  return error
}

function createMockApiAdapter(): AxiosAdapter {
  return async (config) => {
    if (config.url === '/categories') {
      return { data: MOCK_CATEGORIES, status: 200, statusText: 'OK', headers: {}, config }
    }
    if (config.url === '/brands') {
      return { data: MOCK_BRANDS, status: 200, statusText: 'OK', headers: {}, config }
    }
    const params = (config.params ?? {}) as Record<string, string | number>
    const sp = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
      sp.set(k, String(v))
    }
    const pageData = filterMockProducts(parseProductFilters(sp))
    return { data: pageData, status: 200, statusText: 'OK', headers: {}, config }
  }
}

function RouterHelper() {
  const { search } = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <span data-testid="location-search">{search}</span>
      <button type="button" onClick={() => navigate(-1)}>
        Go Back
      </button>
    </>
  )
}

function renderProducts(initialUrl = '/products') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <ProductListPage />
        <RouterHelper />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
})

test('loads real API tree categories and initializes filters from URL without looping', async () => {
  let productCalls = 0
  const baseAdapter = createMockApiAdapter()
  apiClient.defaults.adapter = async (config) => {
    if (config.url === '/products') productCalls += 1
    return baseAdapter(config)
  }

  renderProducts('/products?category=road&frame_size=M')

  expect(screen.getByRole('heading', { level: 1, name: 'Danh sách sản phẩm' })).toBeInTheDocument()
  expect(await screen.findByRole('link', { name: /Aerion R7 Carbon/i })).toHaveAttribute(
    'href',
    '/products/aerion-r7-carbon',
  )
  expect(screen.getByLabelText('Loại sản phẩm')).toHaveValue('road')
  expect(screen.getByLabelText('Cỡ khung')).toHaveValue('M')
  expect(productCalls).toBe(1)
})

test('updates URL on search/sort/pagination and syncs inputs when navigating Back', async () => {
  apiClient.defaults.adapter = createMockApiAdapter()
  const user = userEvent.setup()

  renderProducts('/products')
  expect(await screen.findByText('Hiển thị 6 / 10 sản phẩm')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Trang sau' }))
  expect(screen.getByTestId('location-search')).toHaveTextContent('page=2')

  await user.selectOptions(screen.getByLabelText('Sắp xếp'), 'price_asc')
  expect(screen.getByTestId('location-search')).toHaveTextContent('sort=price_asc')
  expect(screen.getByTestId('location-search')).not.toHaveTextContent('page=2')

  const searchInput = screen.getByLabelText('Tìm kiếm sản phẩm')
  await user.type(searchInput, 'Aerion')
  await user.click(screen.getByRole('button', { name: 'Tìm kiếm' }))
  expect(screen.getByTestId('location-search')).toHaveTextContent('q=Aerion')

  await user.click(screen.getByRole('button', { name: 'Go Back' }))
  expect(screen.getByTestId('location-search')).not.toHaveTextContent('q=Aerion')
  expect(screen.getByLabelText('Tìm kiếm sản phẩm')).toHaveValue('')
})

test('shows empty state and resets filters, and handles out-of-range page', async () => {
  apiClient.defaults.adapter = createMockApiAdapter()
  const user = userEvent.setup()

  renderProducts('/products?q=khong-co-xe-nao-het')
  expect(await screen.findByText('Không tìm thấy sản phẩm phù hợp.')).toBeInTheDocument()

  await user.click(screen.getAllByRole('button', { name: 'Xoá bộ lọc' })[0])
  expect(screen.getByTestId('location-search')).toHaveTextContent('')
  expect(await screen.findByText('Hiển thị 6 / 10 sản phẩm')).toBeInTheDocument()
})

test('shows out-of-range notice with back-to-first-page button when page exceeds total', async () => {
  apiClient.defaults.adapter = createMockApiAdapter()
  const user = userEvent.setup()

  renderProducts('/products?page=99')
  expect(await screen.findByText('Trang bạn chọn vượt quá số trang hiện có.')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Về trang 1' }))
  expect(await screen.findByText('Hiển thị 6 / 10 sản phẩm')).toBeInTheDocument()
})

test('shows validation alert without retry button when min_price exceeds max_price', () => {
  apiClient.defaults.adapter = createMockApiAdapter()

  renderProducts('/products?min_price=50000000&max_price=10000000')
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Giá tối thiểu không được lớn hơn giá tối đa.',
  )
  expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument()
})

test('renders error alert and retries on API failure', async () => {
  let calls = 0
  const baseAdapter = createMockApiAdapter()
  apiClient.defaults.adapter = async (config) => {
    if (config.url === '/products') {
      calls += 1
      if (calls === 1) {
        throw makeAxiosError(config, 500, 'Không thể tải danh sách sản phẩm.')
      }
    }
    return baseAdapter(config)
  }

  const user = userEvent.setup()
  renderProducts('/products')

  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải danh sách sản phẩm.')
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(await screen.findByText('Hiển thị 6 / 10 sản phẩm')).toBeInTheDocument()
  expect(calls).toBe(2)
})

test('supports quick category tabs, frame size chips, price presets, and removable active filter chips', async () => {
  apiClient.defaults.adapter = createMockApiAdapter()
  const user = userEvent.setup()

  renderProducts('/products')
  expect(await screen.findByText('Hiển thị 6 / 10 sản phẩm')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Xe đạp Road' }))
  expect(screen.getByTestId('location-search')).toHaveTextContent('category=road')

  await user.click(screen.getByRole('button', { name: 'M', pressed: false }))
  expect(screen.getByTestId('location-search')).toHaveTextContent('frame_size=M')

  await user.click(screen.getByRole('button', { name: 'Trên 30 triệu' }))
  expect(screen.getByTestId('location-search')).toHaveTextContent('min_price=30000000')

  await user.click(screen.getByRole('button', { name: 'Bỏ bộ lọc Cỡ khung: M' }))
  expect(screen.getByTestId('location-search')).not.toHaveTextContent('frame_size=M')
})
