import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from '@/App'
import * as authApi from '@/features/auth/api'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'

beforeEach(() => {
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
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
  vi.unstubAllEnvs()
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
beforeEach(() => vi.stubEnv('DEV', true))
afterEach(() => vi.unstubAllEnvs())

test('opens user management from the sidebar and updates a demo account with confirmation', async () => {
  const user = userEvent.setup()
  renderPage('/admin')
  const navigation = await screen.findByRole(
    'navigation',
    { name: 'Điều hướng quản trị' },
    { timeout: 5000 },
  )
  await user.click(within(navigation).getByRole('link', { name: 'Người dùng' }))
  expect(
    await screen.findByText('Hiển thị 1–10 / 15 người dùng', undefined, { timeout: 5000 }),
  ).toBeInTheDocument()
  expect(
    within(navigation).getByRole('link', { name: 'Người dùng', current: 'page' }),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Khóa customer01' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận' }),
  )
  expect(await screen.findByRole('button', { name: 'Mở khóa customer01' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Đổi quyền customer01' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận' }),
  )
  expect(
    await within(screen.getByRole('row', { name: /customer01/ })).findByText('Quản trị viên'),
  ).toBeInTheDocument()
}, 15000)

test('opens a direct user route and protects the current demo administrator', async () => {
  renderPage('/admin/users')
  const row = await screen.findByRole('row', { name: /admin-demo/ }, { timeout: 5000 })
  expect(within(row).getByText('Bạn')).toBeInTheDocument()
  expect(within(row).queryByRole('button')).not.toBeInTheDocument()
}, 15000)
