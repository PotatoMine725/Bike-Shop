import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { ApiError, apiClient } from '@/api/client'
import { ComparePage } from '@/features/compare/ComparePage'
import {
  fetchComparableCatalog,
  fetchComparableProduct,
  parseCompareSlugs,
  type ComparableProductDetail,
  type ComparableProductSummary,
} from '@/features/compare/compareApi'

function createTestClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })
}

function renderCompare(initialUrl = '/compare') {
  return render(
    <QueryClientProvider client={createTestClient()}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/products/:slug" element={<h1>Chi tiết sản phẩm</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const sampleCatalog: ComparableProductSummary[] = [
  {
    id: 1,
    slug: 'aerion-r7-carbon',
    name: 'Aerion R7 Carbon',
    brand: 'Aerion',
    category: 'Xe đạp Road',
    min_price: 38_500_000,
    in_stock: true,
    image_url: null,
  },
  {
    id: 2,
    slug: 'velopath-gravel-gx',
    name: 'VeloPath Gravel GX',
    brand: 'VeloPath',
    category: 'Xe đạp Touring',
    min_price: 22_800_000,
    in_stock: true,
    image_url: null,
  },
  {
    id: 3,
    slug: 'trailx-enduro-pro',
    name: 'TrailX Enduro Pro',
    brand: 'TrailX',
    category: 'Xe đạp MTB',
    min_price: 54_000_000,
    in_stock: false,
    image_url: null,
  },
]

const sampleDetails: Record<string, ComparableProductDetail> = {
  'aerion-r7-carbon': {
    ...sampleCatalog[0],
    specs: {
      frame: 'Carbon T800',
      drivetrain: 'Shimano 105 Di2 12s',
      brakes: 'Đĩa thuỷ lực Shimano 105',
      weight: '8.1 kg',
    },
    variants: [
      {
        id: 101,
        sku: 'RD-S',
        attributes: { color: 'Đen', size: 'S' },
        price: 38_500_000,
        compare_at_price: null,
        stock: 3,
      },
      {
        id: 102,
        sku: 'RD-M',
        attributes: { color: 'Đen', size: 'M' },
        price: 38_500_000,
        compare_at_price: null,
        stock: 2,
      },
    ],
    images: [],
  },
  'velopath-gravel-gx': {
    ...sampleCatalog[1],
    specs: {
      frame: 'Nhôm 6061 Double-Butted',
      drivetrain: 'Shimano GRX 400 10s',
      brakes: 'Đĩa thuỷ lực Shimano 105',
      weight: '10.4 kg',
    },
    variants: [
      {
        id: 201,
        sku: 'GV-M',
        attributes: { color: 'Xanh rêu', size: 'M' },
        price: 22_800_000,
        compare_at_price: null,
        stock: 4,
      },
    ],
    images: [],
  },
  'trailx-enduro-pro': {
    ...sampleCatalog[2],
    specs: {
      frame: 'Carbon Full-Suspension',
      drivetrain: 'SRAM GX Eagle 12s',
      brakes: 'Đĩa thuỷ lực 4 piston',
      weight: '14.2 kg',
    },
    variants: [],
    images: [],
  },
}

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test('compareApi defaults to real apiClient, supports mock mode, and parses max 3 unique slugs', async () => {
  const getSpy = vi
    .spyOn(apiClient, 'get')
    .mockResolvedValueOnce({ data: { items: sampleCatalog, page: 1, page_size: 100, total: 3 } })
    .mockResolvedValueOnce({ data: sampleDetails['aerion-r7-carbon'] })

  expect(await fetchComparableCatalog()).toEqual(sampleCatalog)
  expect(getSpy).toHaveBeenCalledWith('/products', {
    params: { page: 1, page_size: 100 },
    signal: undefined,
  })

  expect(await fetchComparableProduct('aerion-r7-carbon')).toEqual(
    sampleDetails['aerion-r7-carbon'],
  )
  expect(getSpy).toHaveBeenCalledWith('/products/aerion-r7-carbon', { signal: undefined })

  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const mockList = await fetchComparableCatalog()
  expect(mockList.length).toBeGreaterThanOrEqual(3)
  expect(getSpy).toHaveBeenCalledTimes(2)

  expect(parseCompareSlugs('a, b, a, c, d')).toEqual(['a', 'b', 'c'])
  expect(parseCompareSlugs(null)).toEqual([])
})

test('loads bikes from ?slugs= using real catalog schema, formats prices/sizes, highlights best price, and filters differences', async () => {
  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/products') {
      return { data: { items: sampleCatalog, page: 1, page_size: 100, total: 3 } }
    }
    const slug = String(url).replace('/products/', '')
    if (sampleDetails[slug]) {
      return { data: sampleDetails[slug] }
    }
    throw new ApiError('Not found', 404, 'not_found')
  })

  const user = userEvent.setup()
  renderCompare('/compare?slugs=aerion-r7-carbon,velopath-gravel-gx')

  expect(await screen.findByText('Carbon T800')).toBeInTheDocument()
  expect(screen.getByText('Nhôm 6061 Double-Butted')).toBeInTheDocument()
  expect(screen.getByText('38.500.000 ₫')).toBeInTheDocument()
  expect(screen.getByText('22.800.000 ₫')).toBeInTheDocument()
  expect(screen.getByText('S, M')).toBeInTheDocument()
  expect(screen.getByText('M')).toBeInTheDocument()
  expect(screen.getByText('Giá tốt nhất')).toBeInTheDocument()
  expect(screen.getAllByText('Đĩa thuỷ lực Shimano 105')).toHaveLength(2)

  await user.click(screen.getByLabelText('Chỉ hiện điểm khác biệt'))
  expect(screen.queryByText('Đĩa thuỷ lực Shimano 105')).not.toBeInTheDocument()
  expect(screen.getByText('Carbon T800')).toBeInTheDocument()
})

test('lets user add a bike from picker and remove a bike from comparison', async () => {
  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/products') {
      return { data: { items: sampleCatalog, page: 1, page_size: 100, total: 3 } }
    }
    const slug = String(url).replace('/products/', '')
    return { data: sampleDetails[slug] }
  })

  const user = userEvent.setup()
  renderCompare('/compare')

  expect(
    await screen.findByText('Chọn ít nhất 2 mẫu xe để bắt đầu so sánh thông số.'),
  ).toBeInTheDocument()
  await screen.findByRole('option', { name: /Aerion R7 Carbon/ })

  await user.selectOptions(screen.getByLabelText('Thêm sản phẩm để so sánh'), 'aerion-r7-carbon')
  expect(await screen.findByText('Carbon T800')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Bỏ Aerion R7 Carbon khỏi bảng so sánh' }))
  expect(
    await screen.findByText('Chọn ít nhất 2 mẫu xe để bắt đầu so sánh thông số.'),
  ).toBeInTheDocument()
})

test('shows recoverable error banners when catalog or detail requests fail', async () => {
  vi.spyOn(apiClient, 'get').mockRejectedValueOnce(new ApiError('Server error', 500, 'server_error'))
  const { unmount } = renderCompare('/compare')
  expect(
    await screen.findByText('Không thể tải danh sách sản phẩm để so sánh. Vui lòng thử lại.'),
  ).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
  unmount()

  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/products') {
      return { data: { items: sampleCatalog, page: 1, page_size: 100, total: 3 } }
    }
    throw new ApiError('Not found', 404, 'not_found')
  })

  renderCompare('/compare?slugs=unknown-bike')
  expect(
    await screen.findByText('Không thể tải thông số của một số sản phẩm đã chọn. Vui lòng thử lại.'),
  ).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument()
})
