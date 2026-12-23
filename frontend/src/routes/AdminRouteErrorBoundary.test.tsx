import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import App from '@/App'

vi.mock('@/routes/AdminRoutes', () => {
  throw new Error('Admin chunk unavailable')
})

afterEach(() => vi.restoreAllMocks())

test('shows a recoverable error when the admin route fails to load', async () => {
  const user = userEvent.setup()
  vi.spyOn(console, 'error').mockImplementation(() => {})

  render(
    <MemoryRouter initialEntries={['/admin']}>
      <App />
    </MemoryRouter>,
  )

  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải trang quản trị')
  expect(screen.getByRole('button', { name: 'Tải lại trang' })).toBeInTheDocument()

  const homeLink = screen.getByRole('link', { name: 'Về trang chủ' })
  expect(homeLink).toHaveAttribute('href', '/')
  await user.click(homeLink)
  expect(await screen.findByRole('heading', { name: 'Bike Shop' })).toBeInTheDocument()
})
