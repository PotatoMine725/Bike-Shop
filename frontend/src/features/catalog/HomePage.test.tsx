import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { AxiosAdapter, AxiosError, InternalAxiosRequestConfig } from 'axios'
import { MemoryRouter } from 'react-router-dom'

import { apiClient } from '@/api/client'
import { HomePage } from '@/features/catalog/HomePage'
import { mockCategoryTree, mockFeaturedProducts } from '@/features/catalog/mockCatalog'

const originalAdapter = apiClient.defaults.adapter

function makeAxiosError(config: InternalAxiosRequestConfig, status: number, message: string): AxiosError {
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

function renderHome() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
  vi.unstubAllEnvs()
})

test('loads category tree and featured products from real API by default', async () => {
  const adapter: AxiosAdapter = async (config) => {
    if (config.url === '/categories') {
      return { data: mockCategoryTree, status: 200, statusText: 'OK', headers: {}, config }
    }
    return {
      data: { items: mockFeaturedProducts.slice(0, 2), page: 1, page_size: 6, total: 2 },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }
  }
  apiClient.defaults.adapter = adapter

  renderHome()

  expect(screen.getByRole('status')).toHaveTextContent('Đang tải sản phẩm nổi bật…')

  const firstProduct = mockFeaturedProducts[0]
  const productLink = await screen.findByRole('link', { name: new RegExp(firstProduct.name, 'i') })
  expect(productLink).toHaveAttribute('href', `/products/${firstProduct.slug}`)

  const categoriesSection = screen.getByRole('region', { name: 'Danh mục nổi bật' })
  expect(within(categoriesSection).getByRole('link', { name: /Xe đạp Road/i })).toHaveAttribute(
    'href',
    '/products?category=road',
  )
  expect(within(categoriesSection).getByRole('link', { name: /Phụ kiện/i })).toHaveAttribute(
    'href',
    '/products?category=phu-kien',
  )
})

test('still renders products when categories endpoint fails', async () => {
  const adapter: AxiosAdapter = async (config) => {
    if (config.url === '/categories') {
      throw makeAxiosError(config, 500, 'Categories unavailable')
    }
    return {
      data: { items: mockFeaturedProducts.slice(0, 1), page: 1, page_size: 6, total: 1 },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }
  }
  apiClient.defaults.adapter = adapter

  renderHome()

  expect(await screen.findByRole('link', { name: /Aerion R7 Carbon/i })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Danh mục nổi bật' })).not.toBeInTheDocument()
})

test('renders empty state when API returns no products', async () => {
  const adapter: AxiosAdapter = async (config) => {
    if (config.url === '/categories') {
      return { data: mockCategoryTree, status: 200, statusText: 'OK', headers: {}, config }
    }
    return {
      data: { items: [], page: 1, page_size: 6, total: 0 },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }
  }
  apiClient.defaults.adapter = adapter

  renderHome()

  expect(await screen.findByText('Hiện chưa có sản phẩm nào để hiển thị.')).toBeInTheDocument()
})

test('renders error alert and retries products fetch on click', async () => {
  let productCalls = 0
  const adapter: AxiosAdapter = async (config) => {
    if (config.url === '/categories') {
      return { data: mockCategoryTree, status: 200, statusText: 'OK', headers: {}, config }
    }
    productCalls += 1
    if (productCalls === 1) {
      throw makeAxiosError(config, 500, 'Không thể tải danh sách sản phẩm.')
    }
    return {
      data: { items: mockFeaturedProducts.slice(0, 1), page: 1, page_size: 6, total: 1 },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }
  }
  apiClient.defaults.adapter = adapter

  const user = userEvent.setup()
  renderHome()

  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải danh sách sản phẩm.')
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(await screen.findByRole('link', { name: /Aerion R7 Carbon/i })).toBeInTheDocument()
  expect(productCalls).toBe(2)
})
