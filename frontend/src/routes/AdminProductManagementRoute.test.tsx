import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { apiClient } from '@/api/client'
import App from '@/App'
import { resetMockAdminProducts } from '@/features/admin/products/mock'
import * as authApi from '@/features/auth/api'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'

beforeEach(() => {
  setAccessToken('test-admin-token')
  vi.spyOn(authApi, 'fetchCurrentUser').mockResolvedValue({
    id: 'admin-test',
    username: 'admin',
    first_name: 'Admin',
    last_name: 'User',
    dob: null,
    roles: ['admin'],
  })
})

afterEach(() => {
  clearAccessToken()
  vi.restoreAllMocks()
})

function renderPage(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  resetMockAdminProducts()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetMockAdminProducts()
})

test('opens edit from the list, preserves the slug and saves the edited name', async () => {
  const user = userEvent.setup()
  renderPage('/admin/products')
  await screen.findByText('Hiển thị 1–10 / 15 sản phẩm', undefined, { timeout: 5000 })
  await user.click(screen.getByLabelText('Tìm kiếm'))
  await user.paste('aero-r2')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  await user.click(await screen.findByRole('link', { name: 'Sửa Xe đạp đường trường Aero R2' }))
  expect(
    await screen.findByRole('heading', { name: 'Chỉnh sửa sản phẩm', level: 1 }),
  ).toBeInTheDocument()
  expect(await screen.findByLabelText('Tên sản phẩm')).toHaveValue('Xe đạp đường trường Aero R2')
  expect(screen.getByLabelText('Slug')).toHaveValue('aero-r2')
  await user.clear(screen.getByLabelText('Tên sản phẩm'))
  await user.paste('Xe đạp Road cập nhật')
  expect(screen.getByLabelText('Slug')).toHaveValue('aero-r2')
  await user.click(screen.getByRole('button', { name: 'Lưu sản phẩm' }))
  expect(
    await screen.findByText('Đã cập nhật sản phẩm Xe đạp Road cập nhật.', undefined, {
      timeout: 5000,
    }),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Về danh sách sản phẩm' }))
  await user.click(screen.getByLabelText('Tìm kiếm'))
  await user.paste('aero-r2')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByRole('row', { name: /Xe đạp Road cập nhật/ })).toBeInTheDocument()
}, 15000)

test('toggles and removes a product through list actions with confirmation', async () => {
  const user = userEvent.setup()
  renderPage('/admin/products')
  await screen.findByLabelText('Tìm kiếm', undefined, { timeout: 5000 })
  await user.click(screen.getByLabelText('Tìm kiếm'))
  await user.paste('brake-b2')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  let row = await screen.findByRole('row', { name: /Bộ phanh cơ B2/ })
  expect(within(row).getByText('Ngừng bán', { exact: true })).toBeInTheDocument()
  await user.click(within(row).getByRole('button', { name: 'Bật bán Bộ phanh cơ B2' }))
  expect(await within(row).findByText('Đang bán')).toBeInTheDocument()
  row = screen.getByRole('row', { name: /Bộ phanh cơ B2/ })
  await user.click(within(row).getByRole('button', { name: 'Xóa Bộ phanh cơ B2' }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Hủy' }))
  expect(row).toBeInTheDocument()
  await user.click(within(row).getByRole('button', { name: 'Xóa Bộ phanh cơ B2' }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xóa' }))
  expect(await screen.findByText('Không tìm thấy sản phẩm phù hợp.')).toBeInTheDocument()
  expect(screen.getByText('Đã xóa sản phẩm Bộ phanh cơ B2.')).toBeInTheDocument()
}, 15000)

test('adds variants and images on the edit page and derives the inventory total', async () => {
  const user = userEvent.setup()
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: vi.fn().mockReturnValue('blob:route-test'),
      revokeObjectURL: vi.fn(),
    }),
  )
  renderPage('/admin/products/road-r2/edit')
  await screen.findByRole('heading', { name: 'Biến thể và tồn kho' }, { timeout: 5000 })
  await user.click(screen.getByRole('button', { name: 'Thêm biến thể' }))
  await user.click(screen.getByLabelText('SKU'))
  await user.paste('ROAD-PLUS')
  await user.click(screen.getByLabelText('Giá bán (đ)'))
  await user.paste('1000000')
  await user.clear(screen.getByLabelText('Tồn kho'))
  await user.paste('3')
  await user.click(screen.getByRole('button', { name: 'Lưu biến thể' }))
  expect(
    await screen.findByText('Đã lưu biến thể.', undefined, { timeout: 5000 }),
  ).toBeInTheDocument()
  expect(screen.getByText('Giá từ 1.000.000đ · Tổng tồn kho 11')).toBeInTheDocument()
  await user.upload(
    screen.getByLabelText('Chọn ảnh'),
    new File(['image'], 'road.png', { type: 'image/png' }),
  )
  await user.click(screen.getByRole('button', { name: 'Thêm ảnh' }))
  expect(await screen.findByRole('img', { name: 'road.png' })).toHaveAttribute(
    'src',
    'blob:route-test',
  )
}, 15000)

test('reports missing products and loads real API product detail outside demo mode', async () => {
  const { unmount } = renderPage('/admin/products/missing/edit')
  expect(
    await screen.findByText('Không tìm thấy sản phẩm cần quản lý.', undefined, { timeout: 5000 }),
  ).toBeInTheDocument()
  unmount()

  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/admin/categories') {
      return { data: [{ id: 1, name: 'Đường trường', slug: 'road', parent_id: null, type: 'bike' }] }
    }
    if (url === '/brands') {
      return { data: [{ id: 10, name: 'Aero', slug: 'aero', logo_url: null }] }
    }
    return {
      data: {
        id: 5,
        name: 'Xe đạp API edit',
        slug: 'xe-dap-api-edit',
        type: 'bike',
        category_id: 1,
        category_name: 'Đường trường',
        brand_id: 10,
        brand_name: 'Aero',
        description: 'Mô tả API',
        min_price: 12_000_000,
        stock: 4,
        is_active: true,
        variants: [],
        images: [],
      },
    }
  })

  renderPage('/admin/products/5/edit')
  expect(await screen.findByLabelText('Tên sản phẩm')).toHaveValue('Xe đạp API edit')
  expect(screen.queryByText('Dữ liệu demo')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Lưu sản phẩm' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Thêm biến thể' })).toBeInTheDocument()
}, 15000)

test('returns to a valid page when toggling removes the last filtered results', async () => {
  const user = userEvent.setup()
  renderPage('/admin/products')
  await screen.findByLabelText('Trạng thái', undefined, { timeout: 5000 })
  await user.selectOptions(screen.getByLabelText('Trạng thái'), 'active')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  await screen.findByText('Hiển thị 1–10 / 12 sản phẩm')
  await user.click(screen.getByRole('button', { name: 'Trang sau' }))
  await screen.findByText('Hiển thị 11–12 / 12 sản phẩm')
  await user.click(
    within(screen.getByRole('table')).getAllByRole('button', { name: /^Ngừng bán / })[0],
  )
  await screen.findByText('Hiển thị 11–11 / 11 sản phẩm')
  await user.click(within(screen.getByRole('table')).getByRole('button', { name: /^Ngừng bán / }))
  expect(await screen.findByText('Hiển thị 1–10 / 10 sản phẩm')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()
}, 15000)

