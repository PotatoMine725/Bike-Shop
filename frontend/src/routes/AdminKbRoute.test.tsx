import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import App from '@/App'
import * as kbApi from '@/features/admin-kb/api'
import * as authApi from '@/features/auth/api'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'

vi.mock('@/features/admin-kb/api')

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
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

test('opens the chatbot knowledge page from the admin sidebar', async () => {
  const user = userEvent.setup()
  vi.mocked(kbApi.listKbDocuments).mockResolvedValue({ items: [], total: 0, page: 1, size: 20 })
  renderPage('/admin')

  const navigation = await screen.findByRole(
    'navigation',
    { name: 'Điều hướng quản trị' },
    { timeout: 5000 },
  )
  await user.click(within(navigation).getByRole('link', { name: 'Kiến thức chatbot' }))

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Kiến thức chatbot' }),
  ).toBeInTheDocument()
  expect(await screen.findByText('Chưa có tài liệu phù hợp.')).toBeInTheDocument()
})
