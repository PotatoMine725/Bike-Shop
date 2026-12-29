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
  vi.restoreAllMocks()
  resetMockAdminProducts()
})

async function fillForm(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByLabelText('Tên sản phẩm'))
  await user.paste(name)
  await user.selectOptions(screen.getByLabelText('Danh mục'), 'road')
  await user.selectOptions(screen.getByLabelText('Thương hiệu'), 'aero')
}

test('creates a demo product from the list, invalidates the list and returns a searchable product', async () => {
  const user = userEvent.setup()
  renderPage('/admin/products')
  expect(
    await screen.findByText('Hiển thị 1–10 / 15 sản phẩm', undefined, { timeout: 5000 }),
  ).toBeInTheDocument()

  await user.click(screen.getByRole('link', { name: 'Thêm sản phẩm' }))
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Thêm sản phẩm' }),
  ).toBeInTheDocument()
  const navigation = screen.getByRole('navigation', { name: 'Điều hướng quản trị' })
  expect(
    within(navigation).getByRole('link', { name: 'Sản phẩm', current: 'page' }),
  ).toBeInTheDocument()

  await fillForm(user, 'Xe đạp Demo mới')
  await user.click(screen.getByLabelText('Mô tả'))
  await user.paste('Sản phẩm mới trong phiên demo')
  expect(screen.getByLabelText('Slug')).toHaveValue('xe-dap-demo-moi')
  await user.click(screen.getByRole('button', { name: 'Lưu sản phẩm' }))

  expect(
    await screen.findByText('Đã thêm sản phẩm Xe đạp Demo mới.', undefined, { timeout: 5000 }),
  ).toBeInTheDocument()
  expect(await screen.findByText('Hiển thị 1–10 / 16 sản phẩm')).toBeInTheDocument()

  await user.click(screen.getByLabelText('Tìm kiếm'))
  await user.paste('xe-dap-demo-moi')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  const row = await screen.findByRole('row', { name: /Xe đạp Demo mới/ })
  expect(within(row).getByText('0đ')).toBeInTheDocument()
  expect(within(row).getByText('0')).toBeInTheDocument()
  expect(within(row).getByText('Ngừng bán')).toBeInTheDocument()
  expect(within(row).getByText('Aero')).toBeInTheDocument()
}, 15000)

test('rejects an existing slug and cancellation creates no product', async () => {
  const user = userEvent.setup()
  renderPage('/admin/products/new')
  await screen.findByRole('heading', { level: 1, name: 'Thêm sản phẩm' })
  await fillForm(user, 'Sản phẩm không được lưu')
  await user.clear(screen.getByLabelText('Slug'))
  await user.paste('aero-r2')
  await user.click(screen.getByRole('button', { name: 'Lưu sản phẩm' }))

  expect(
    await screen.findByText('Slug này đã được sử dụng.', undefined, { timeout: 5000 }),
  ).toBeInTheDocument()
  expect(screen.getByLabelText('Tên sản phẩm')).toHaveValue('Sản phẩm không được lưu')

  await user.click(screen.getByRole('button', { name: 'Hủy' }))
  await screen.findByRole('heading', { level: 1, name: 'Sản phẩm' })
  await user.click(screen.getByLabelText('Tìm kiếm'))
  await user.paste('Sản phẩm không được lưu')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByText('Không tìm thấy sản phẩm phù hợp.')).toBeInTheDocument()
}, 15000)

test('renders the creation form using real backend API outside demo mode', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/admin/categories') {
      return { data: [{ id: 1, name: 'Đường trường', slug: 'road', parent_id: null, type: 'bike' }] }
    }
    return { data: [{ id: 10, name: 'Aero', slug: 'aero', logo_url: null }] }
  })

  renderPage('/admin/products/new')
  expect(await screen.findByRole('button', { name: 'Lưu sản phẩm' })).toBeInTheDocument()
  expect(screen.queryByText('Dữ liệu demo')).not.toBeInTheDocument()
})

