import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { apiClient } from '@/api/client'

import { AdminProductList } from './AdminProductList'
import { getMockAdminProducts } from './mock'
import type { AdminProductResult } from './types'

vi.mock('./mock', async (importOriginal) => {
  const original = await importOriginal<typeof import('./mock')>()
  return { ...original, getMockAdminProducts: vi.fn(original.getMockAdminProducts) }
})

beforeEach(async () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const actual = await vi.importActual<typeof import('./mock')>('./mock')
  vi.mocked(getMockAdminProducts).mockReset().mockImplementation(actual.getMockAdminProducts)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminProductList />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

test('renders the demo product table with Vietnamese labels, prices and pagination', async () => {
  renderList()
  expect(screen.getByRole('heading', { name: 'Sản phẩm' })).toBeInTheDocument()
  const table = await screen.findByRole('table')
  expect(screen.getByText('Dữ liệu demo')).toBeInTheDocument()
  expect(within(table).getAllByRole('row')).toHaveLength(11)
  for (const name of [
    'Sản phẩm',
    'Loại',
    'Danh mục',
    'Thương hiệu',
    'Giá từ',
    'Tồn kho',
    'Trạng thái',
  ]) {
    expect(within(table).getByRole('columnheader', { name })).toBeInTheDocument()
  }
  const row = within(table).getByRole('row', { name: /Bình nước thể thao/ })
  expect(within(row).getByText('140.000đ')).toBeInTheDocument()
  expect(within(row).getByText('28')).toBeInTheDocument()
  expect(within(row).getByText('Đang bán')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Bảng danh sách sản phẩm' })).toHaveAttribute(
    'tabindex',
    '0',
  )
  expect(screen.getByText('Hiển thị 1–10 / 15 sản phẩm')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeEnabled()
})

test('changes page, applies combined filters from page one, then resets the list', async () => {
  const user = userEvent.setup()
  renderList()
  expect(await screen.findByText('Hiển thị 1–10 / 15 sản phẩm')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Trang sau' }))
  expect(await screen.findByText('Hiển thị 11–15 / 15 sản phẩm')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Trang trước' })).toBeEnabled()

  await user.type(screen.getByLabelText('Tìm kiếm'), 'xe dap dia hinh')
  await user.selectOptions(screen.getByLabelText('Loại sản phẩm'), 'bike')
  await user.selectOptions(screen.getByLabelText('Danh mục'), 'mtb')
  await user.selectOptions(screen.getByLabelText('Trạng thái'), 'active')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByText('Hiển thị 1–2 / 2 sản phẩm')).toBeInTheDocument()
  expect(screen.getByRole('rowheader', { name: /Trail M1/ })).toBeInTheDocument()
  expect(screen.getByRole('rowheader', { name: /Trail M2/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()

  await user.click(screen.getByRole('button', { name: 'Đặt lại' }))
  expect(await screen.findByText('Hiển thị 1–10 / 15 sản phẩm')).toBeInTheDocument()
  expect(screen.getByLabelText('Tìm kiếm')).toHaveValue('')
  expect(screen.getByLabelText('Loại sản phẩm')).toHaveValue('')
  expect(screen.getByLabelText('Danh mục')).toHaveValue('')
  expect(screen.getByLabelText('Trạng thái')).toHaveValue('all')
})

test('shows an empty result, preserves the filters and lets the user reset them', async () => {
  const user = userEvent.setup()
  renderList()
  await screen.findByRole('table')
  await user.type(screen.getByLabelText('Tìm kiếm'), 'not-a-product')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByText('Không tìm thấy sản phẩm phù hợp.')).toBeInTheDocument()
  expect(screen.getByText('0 sản phẩm')).toBeInTheDocument()
  expect(screen.getByLabelText('Tìm kiếm')).toHaveValue('not-a-product')
  expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Đặt lại' }))
  expect(await screen.findByText('Hiển thị 1–10 / 15 sản phẩm')).toBeInTheDocument()
})

test('announces loading and supports retry after a failed request', async () => {
  const user = userEvent.setup()
  let reject!: (error: Error) => void
  vi.mocked(getMockAdminProducts).mockReturnValueOnce(
    new Promise<AdminProductResult>((_, fail) => {
      reject = fail
    }),
  )
  renderList()
  expect(screen.getByText('Đang tải sản phẩm…')).toBeInTheDocument()
  reject(new Error('Unavailable'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải danh sách sản phẩm.')
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(await screen.findByText('Hiển thị 1–10 / 15 sản phẩm')).toBeInTheDocument()
})

test('loads real API products in production without exposing demo data', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/admin/categories') {
      return { data: [{ id: 1, name: 'Đường trường', slug: 'road', parent_id: null, type: 'bike' }] }
    }
    return {
      data: {
        items: [
          {
            id: 5,
            name: 'Xe đạp API thật',
            slug: 'xe-dap-api-that',
            type: 'bike',
            category_id: 1,
            category_name: 'Đường trường',
            brand_id: 10,
            brand_name: 'Aero',
            min_price: 15_000_000,
            stock: 6,
            is_active: true,
          },
        ],
        page: 1,
        page_size: 10,
        total: 1,
      },
    }
  })

  renderList()
  const table = await screen.findByRole('table')
  expect(within(table).getByRole('row', { name: /Xe đạp API thật/ })).toBeInTheDocument()
  expect(screen.queryByText('Dữ liệu demo')).not.toBeInTheDocument()
  expect(getMockAdminProducts).not.toHaveBeenCalled()
})
