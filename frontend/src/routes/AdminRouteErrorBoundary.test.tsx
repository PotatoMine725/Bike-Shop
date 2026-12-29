import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import App from '@/App'
import { AdminRouteErrorBoundary } from './AdminRouteErrorBoundary'

vi.mock('@/routes/AdminRoutes', () => {
  throw new Error('Admin chunk unavailable')
})

afterEach(() => vi.restoreAllMocks())

test('shows a recoverable error when the admin route fails to load', async () => {
  const user = userEvent.setup()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})

  render(
    <MemoryRouter initialEntries={['/admin']}>
      <App />
    </MemoryRouter>,
  )

  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải trang quản trị')
  expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument()
  expect(log).toHaveBeenCalledWith(
    'Admin route error',
    expect.objectContaining({ name: 'AdminChunkLoadError', cause: expect.any(Error) }),
    expect.any(String),
  )

  const homeLink = screen.getByRole('link', { name: 'Về trang chủ' })
  expect(homeLink).toHaveAttribute('href', '/')
  await user.click(homeLink)
  expect(await screen.findByRole('heading', { name: 'Bike Shop' })).toBeInTheDocument()
})

test('reports render errors separately and can retry a transient render failure', async () => {
  const user = userEvent.setup()
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const error = new Error('Admin render failed')
  let failed = true
  function Child() {
    if (failed) throw error
    return <p>Recovered admin content</p>
  }

  render(
    <MemoryRouter>
      <AdminRouteErrorBoundary>
        <Child />
      </AdminRouteErrorBoundary>
    </MemoryRouter>,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('Trang quản trị gặp lỗi')
  expect(screen.queryByRole('button', { name: 'Tải lại trang' })).not.toBeInTheDocument()
  expect(log).toHaveBeenCalledWith('Admin route error', error, expect.any(String))
  failed = false
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(screen.getByText('Recovered admin content')).toBeInTheDocument()
})
