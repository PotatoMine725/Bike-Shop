import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'

import App from '@/App'
import * as authApi from '@/features/auth/api'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'
import { AdminLayout } from '@/layouts/AdminLayout'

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

function renderPage(path: string | string[], extra?: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={typeof path === 'string' ? [path] : path}>
        <App />
        {extra}
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

test('renders the overview inside the admin layout at /admin', async () => {
  renderPage('/admin')

  const heading = await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })
  expect(screen.getByRole('main')).toContainElement(heading)
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)

  const sidebar = screen.getByRole('complementary')
  const navigation = within(sidebar).getByRole('navigation', { name: 'Điều hướng quản trị' })
  expect(within(navigation).getByRole('link', { name: 'Tổng quan' })).toHaveAttribute(
    'href',
    '/admin',
  )
})

test('renders the dashboard statistics and date filter at /admin', async () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  renderPage('/admin')

  const summary = await screen.findByRole('region', { name: 'Kết quả kinh doanh' })
  expect(within(summary).getByText('Dữ liệu demo')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Áp dụng' })).toBeInTheDocument()
  const statuses = screen.getByRole('region', { name: 'Đơn hàng theo trạng thái' })
  expect(within(statuses).getAllByRole('rowheader')).toHaveLength(8)
  expect(screen.getByRole('region', { name: 'Sản phẩm bán chạy' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Cảnh báo tồn kho' })).toBeInTheDocument()
})

test('keeps the storefront home inside its original layout', () => {
  renderPage('/')

  expect(screen.getByRole('main')).toHaveTextContent('Xe đạp, linh kiện và phụ kiện')
  expect(screen.getByRole('heading', { level: 1, name: 'Bike Shop' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Trang chủ' })).toHaveAttribute('href', '/')
  expect(screen.queryByRole('navigation', { name: 'Điều hướng quản trị' })).not.toBeInTheDocument()
})

const managementRoutes = [
  ['/admin/products', 'Sản phẩm'],
  ['/admin/coupons', 'Mã giảm giá'],
  ['/admin/orders', 'Đơn hàng'],
  ['/admin/users', 'Người dùng'],
] as const

afterEach(() => vi.unstubAllEnvs())

test('opens the functional product list from the admin sidebar', async () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const user = userEvent.setup()
  renderPage('/admin')
  const navigation = await screen.findByRole('navigation', { name: 'Điều hướng quản trị' })
  await user.click(within(navigation).getByRole('link', { name: 'Sản phẩm' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Sản phẩm' })).toBeInTheDocument()
  expect(await screen.findByText('Hiển thị 1–10 / 15 sản phẩm')).toBeInTheDocument()
  expect(within(screen.getByRole('main')).getByRole('table')).toBeInTheDocument()
  expect(
    within(navigation).getByRole('link', { name: 'Sản phẩm', current: 'page' }),
  ).toBeInTheDocument()
})

test.each(managementRoutes)('renders the management page at %s', async (path, title) => {
  renderPage(path)

  expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  const navigation = screen.getByRole('navigation', { name: 'Điều hướng quản trị' })
  const activeLink = within(navigation).getByRole('link', { name: title, current: 'page' })
  expect(activeLink).toHaveAttribute('href', path)
  expect(within(navigation).getByRole('link', { name: 'Tổng quan' })).not.toHaveAttribute(
    'aria-current',
  )
})

function HistoryBack() {
  const navigate = useNavigate()
  return (
    <>
      <button onClick={() => navigate(-1)}>Back</button>
      <button onClick={() => navigate(1)}>Forward</button>
    </>
  )
}

test('keeps sidebar navigation and browser history in sync', async () => {
  const user = userEvent.setup()
  renderPage('/admin', <HistoryBack />)
  const navigation = await screen.findByRole('navigation', { name: 'Điều hướng quản trị' })

  for (const [path, title] of managementRoutes) {
    await user.click(within(navigation).getByRole('link', { name: title }))
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(within(navigation).getByRole('link', { current: 'page' })).toHaveAttribute('href', path)
  }

  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Đơn hàng' })).toBeInTheDocument()
  await user.click(within(navigation).getByRole('link', { name: 'Tổng quan' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument()
  expect(within(navigation).getByRole('link', { current: 'page' })).toHaveAttribute(
    'href',
    '/admin',
  )
})

test('offers functional quick links from the overview', async () => {
  const user = userEvent.setup()
  renderPage('/admin')
  await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })
  const main = screen.getByRole('main')

  for (const [path, title] of managementRoutes) {
    expect(within(main).getByRole('link', { name: new RegExp(title) })).toHaveAttribute(
      'href',
      path,
    )
  }

  await user.click(within(main).getByRole('link', { name: /Sản phẩm/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Sản phẩm' })).toBeInTheDocument()
})

test('supports keyboard toggling and Escape in the mobile admin menu', async () => {
  const user = userEvent.setup()
  renderPage('/admin')

  const toggle = await screen.findByRole('button', { name: 'Mở menu quản trị' })
  const navigation = screen.getByRole('navigation', { name: 'Điều hướng quản trị' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(toggle).toHaveAttribute('aria-controls', navigation.id)

  toggle.focus()
  await user.keyboard('{Enter}')
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(toggle).toHaveAccessibleName('Đóng menu quản trị')

  await user.tab()
  expect(within(navigation).getByRole('link', { name: 'Tổng quan' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(toggle).toHaveFocus()
})

test('closes the mobile admin menu after choosing a management route', async () => {
  const user = userEvent.setup()
  renderPage('/admin')

  const toggle = await screen.findByRole('button', { name: 'Mở menu quản trị' })
  await user.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'true')

  const navigation = screen.getByRole('navigation', { name: 'Điều hướng quản trị' })
  await user.click(within(navigation).getByRole('link', { name: 'Đơn hàng' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Đơn hàng' })).toBeInTheDocument()
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(toggle).toHaveAccessibleName('Mở menu quản trị')
  expect(screen.getByRole('main')).toHaveFocus()
})

test('closes the mobile menu when Escape is pressed outside the sidebar', async () => {
  const user = userEvent.setup()
  renderPage('/admin')

  const toggle = await screen.findByRole('button', { name: 'Mở menu quản trị' })
  await user.click(toggle)
  screen.getByRole('link', { name: 'Về cửa hàng' }).focus()

  await user.keyboard('{Escape}')
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(toggle).toHaveFocus()
})

test('preserves the mobile menu when a nested admin control handles Escape', async () => {
  const user = userEvent.setup()
  const handled = vi.fn()
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route
            index
            element={
              <button
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault()
                    handled()
                  }
                }}
              >
                Nested control
              </button>
            }
          />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
  const toggle = screen.getByRole('button', { name: 'Mở menu quản trị' })
  await user.click(toggle)
  const control = screen.getByRole('button', { name: 'Nested control' })
  control.focus()
  await user.keyboard('{Escape}')
  expect(handled).toHaveBeenCalledOnce()
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  expect(control).toHaveFocus()
})

test('closes the mobile menu when navigating through an overview quick link', async () => {
  const user = userEvent.setup()
  renderPage('/admin')

  const toggle = await screen.findByRole('button', { name: 'Mở menu quản trị' })
  await user.click(toggle)
  await user.click(within(screen.getByRole('main')).getByRole('link', { name: /Sản phẩm/ }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Sản phẩm' })).toBeInTheDocument()
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getByRole('main')).toHaveFocus()
})

test('closes the mobile menu when navigating back and forward', async () => {
  const user = userEvent.setup()
  renderPage(['/admin', '/admin/orders'], <HistoryBack />)
  await screen.findByRole('heading', { level: 1, name: 'Đơn hàng' })
  const toggle = screen.getByRole('button', { name: 'Mở menu quản trị' })

  await user.click(toggle)
  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument()
  expect(toggle).toHaveAttribute('aria-expanded', 'false')

  await user.click(toggle)
  await user.click(screen.getByRole('button', { name: 'Forward' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Đơn hàng' })).toBeInTheDocument()
  expect(toggle).toHaveAttribute('aria-expanded', 'false')

  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument()
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
})

test.each(['/admin/khong-ton-tai', '/admin/products/khong-ton-tai'])(
  'offers a way back to the admin overview at %s',
  async (path) => {
    const user = userEvent.setup()
    renderPage(path)

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: '404 — Không tìm thấy trang',
    })
    const main = screen.getByRole('main')
    expect(main).toContainElement(heading)
    expect(screen.getByRole('navigation', { name: 'Điều hướng quản trị' })).toBeInTheDocument()

    const overviewLink = within(main).getByRole('link', { name: 'Về tổng quan' })
    expect(overviewLink).toHaveAttribute('href', '/admin')
    await user.click(overviewLink)
    expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('navigation', { name: 'Điều hướng quản trị' })).getByRole('link', {
        current: 'page',
      }),
    ).toHaveAttribute('href', '/admin')
  },
)
