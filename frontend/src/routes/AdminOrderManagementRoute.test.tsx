import { resetDemoOrders } from '@/features/admin/orders/mock'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from '@/App'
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
})
afterEach(() => vi.unstubAllEnvs())

beforeEach(() => resetDemoOrders())

test('opens orders from the admin sidebar, processes and refunds a demo order, then shows its updated list status', async () => {
  const user = userEvent.setup()
  renderPage('/admin')
  const navigation = await screen.findByRole(
    'navigation',
    { name: 'Điều hướng quản trị' },
    { timeout: 5000 },
  )
  await user.click(within(navigation).getByRole('link', { name: 'Đơn hàng' }))
  expect(
    await screen.findByText('Hiển thị 1–10 / 15 đơn hàng', undefined, { timeout: 5000 }),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Xem đơn BK2612-0002' }))
  expect(
    await screen.findByRole('heading', { name: 'Đơn hàng BK2612-0002', level: 1 }),
  ).toBeInTheDocument()
  expect(
    within(navigation).getByRole('link', { name: 'Đơn hàng', current: 'page' }),
  ).toBeInTheDocument()
  const actions = screen.getByRole('region', { name: 'Xử lý đơn hàng' })
  await user.click(within(actions).getByRole('button', { name: 'Bắt đầu xử lý' }))
  expect(
    await within(actions).findByRole('button', { name: 'Chuyển sang giao hàng' }),
  ).toBeInTheDocument()
  await user.click(within(actions).getByRole('button', { name: 'Hoàn tiền' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận hoàn tiền' }),
  )
  expect(
    await within(actions).findByText('Đã hoàn tiền đơn hàng trong bản demo.', undefined, {
      timeout: 5000,
    }),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Về danh sách đơn hàng' }))
  const row = await screen.findByRole('row', { name: /BK2612-0002/ })
  expect(within(row).getAllByText('Đã hoàn tiền')).toHaveLength(2)
}, 15000)

test('opens a direct order detail URL and keeps navigation in the admin layout', async () => {
  renderPage('/admin/orders/4')
  expect(
    await screen.findByRole(
      'heading',
      { name: 'Đơn hàng BK2612-0004', level: 1 },
      { timeout: 5000 },
    ),
  ).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Điều hướng quản trị' })).toBeInTheDocument()
  expect(screen.getByText('Xe đạp thành phố C3')).toBeInTheDocument()
}, 15000)
