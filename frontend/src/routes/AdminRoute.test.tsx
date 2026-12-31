import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { ApiError } from '@/api/client'
import App from '@/App'
import { fetchCurrentUser, loginWithPassword, type CurrentUser } from '@/features/auth/api'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'

vi.mock('@/features/auth/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...original,
    fetchCurrentUser: vi.fn(),
    loginWithPassword: vi.fn(),
  }
})

const adminUser: CurrentUser = {
  id: 'admin-1',
  username: 'admin',
  first_name: 'Quản',
  last_name: 'Trị',
  dob: null,
  roles: ['admin'],
}

const customerUser: CurrentUser = {
  id: 'cust-1',
  username: 'customer',
  first_name: 'Khách',
  last_name: 'Hàng',
  dob: null,
  roles: ['customer'],
}

function renderApp(path: string) {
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
  clearAccessToken()
  vi.mocked(fetchCurrentUser).mockReset()
})

afterEach(() => {
  clearAccessToken()
})

test('redirects unauthenticated guests to /login without calling /auth/me or rendering admin UI', async () => {
  renderApp('/admin/orders')

  expect(await screen.findByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeInTheDocument()
  expect(fetchCurrentUser).not.toHaveBeenCalled()
  expect(screen.queryByRole('navigation', { name: 'Điều hướng quản trị' })).not.toBeInTheDocument()
})

test('blocks authenticated customer accounts with a 403 notice and does not render admin layout', async () => {
  setAccessToken('customer-token')
  vi.mocked(fetchCurrentUser).mockResolvedValueOnce(customerUser)

  renderApp('/admin')

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/')
  expect(screen.getByRole('link', { name: 'Đăng nhập tài khoản khác' })).toHaveAttribute(
    'href',
    '/login',
  )
  expect(screen.queryByRole('navigation', { name: 'Điều hướng quản trị' })).not.toBeInTheDocument()
})

test('shows a checking state while verifying roles and grants access to admin accounts', async () => {
  setAccessToken('admin-token')
  let resolveUser!: (user: CurrentUser) => void
  vi.mocked(fetchCurrentUser).mockReturnValueOnce(
    new Promise<CurrentUser>((resolve) => {
      resolveUser = resolve
    }),
  )

  renderApp('/admin')

  expect(await screen.findByText('Đang xác minh quyền truy cập…')).toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Điều hướng quản trị' })).not.toBeInTheDocument()

  resolveUser(adminUser)
  expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Điều hướng quản trị' })).toBeInTheDocument()
})

test('redirects to /login with a session expired notice when /auth/me returns 401', async () => {
  setAccessToken('expired-token')
  vi.mocked(fetchCurrentUser).mockRejectedValueOnce(
    new ApiError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 401, 'http_401'),
  )

  renderApp('/admin/products')

  expect(await screen.findByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeInTheDocument()
  expect(
    screen.getByText('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'),
  ).toBeInTheDocument()
  expect(localStorage.getItem('access_token')).toBeNull()
})

test('shows an error alert with retry when /auth/me fails with a server or network error', async () => {
  const user = userEvent.setup()
  setAccessToken('admin-token')
  vi.mocked(fetchCurrentUser)
    .mockRejectedValueOnce(new ApiError('Lỗi máy chủ', 500, 'http_500'))
    .mockResolvedValueOnce(adminUser)

  renderApp('/admin')

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Không thể xác minh quyền quản trị. Vui lòng thử lại.',
  )
  expect(screen.queryByRole('navigation', { name: 'Điều hướng quản trị' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument()
})

test('redirects to /login immediately if the session token is cleared while inside /admin', async () => {
  setAccessToken('admin-token')
  vi.mocked(fetchCurrentUser).mockResolvedValue(adminUser)

  renderApp('/admin')
  expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument()

  act(() => {
    clearAccessToken()
  })

  expect(await screen.findByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeInTheDocument()
})

test('keeps storefront routes accessible for unauthenticated guests', () => {
  renderApp('/')
  expect(screen.getByRole('heading', { level: 1, name: 'Bike Shop' })).toBeInTheDocument()
  expect(fetchCurrentUser).not.toHaveBeenCalled()
})

test('redirects back to the requested admin route after signing in as an admin', async () => {
  const user = userEvent.setup()
  vi.mocked(loginWithPassword).mockResolvedValueOnce({
    message: 'OK',
    data: {
      access_token: 'fresh-admin-token',
      token_type: 'bearer',
      user: adminUser,
    },
  })
  vi.mocked(fetchCurrentUser).mockResolvedValueOnce(adminUser)

  renderApp('/admin/orders')
  expect(await screen.findByRole('heading', { level: 1, name: 'Đăng nhập' })).toBeInTheDocument()
  await user.type(screen.getByLabelText('Tên đăng nhập hoặc email'), 'admin')
  await user.type(screen.getByLabelText('Mật khẩu'), 'Admin@123')
  await user.click(screen.getByRole('button', { name: 'Đăng nhập' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Đơn hàng' })).toBeInTheDocument()
})

