import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import App from '@/App'
import { clearAccessToken, setAccessToken } from '@/features/auth/session'
import { SESSION_KEY } from '@/features/chat/session'

function renderStore(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  clearAccessToken()
  localStorage.removeItem(SESSION_KEY)
})

test.each(['/', '/products', '/cart', '/khong-ton-tai'])(
  'renders header, main, and footer landmarks on %s',
  (path) => {
    renderStore(path)

    expect(screen.getAllByRole('banner')).toHaveLength(1)
    expect(screen.getAllByRole('navigation')).toHaveLength(1)
    expect(screen.getAllByRole('main')).toHaveLength(1)
    expect(screen.getAllByRole('contentinfo')).toHaveLength(1)
  },
)

test('renders footer links for shopping and customer account', () => {
  renderStore('/')

  const footer = screen.getByRole('contentinfo')
  expect(within(footer).getByText('Bike Shop')).toBeInTheDocument()
  expect(within(footer).getByRole('link', { name: 'Tất cả sản phẩm' })).toHaveAttribute(
    'href',
    '/products',
  )
  expect(within(footer).getByRole('link', { name: 'Tài khoản cá nhân' })).toHaveAttribute(
    'href',
    '/account',
  )
  expect(within(footer).getByRole('link', { name: 'Đơn hàng của tôi' })).toHaveAttribute(
    'href',
    '/account/orders',
  )
  expect(within(footer).getByRole('link', { name: 'Đăng ký' })).toHaveAttribute(
    'href',
    '/register',
  )
  expect(within(footer).getByRole('link', { name: 'Quên mật khẩu' })).toHaveAttribute(
    'href',
    '/forgot-password',
  )
  expect(within(footer).getByRole('link', { name: 'Phụ kiện' })).toHaveAttribute(
    'href',
    '/products?category=phu-kien',
  )
  expect(within(footer).getByText('1900 000 000')).toBeInTheDocument()
  expect(within(footer).getByText('08:00 – 20:00 mỗi ngày')).toBeInTheDocument()
})

test('opens and closes the mobile menu using the toggle button with active nav state', async () => {
  const user = userEvent.setup()
  renderStore('/products')

  const toggleButton = screen.getByRole('button', { name: 'Mở menu' })
  expect(toggleButton).toHaveAttribute('aria-expanded', 'false')

  await user.click(toggleButton)
  expect(toggleButton).toHaveAttribute('aria-expanded', 'true')
  const mobileNav = screen.getByRole('navigation', { name: 'Điều hướng di động' })
  expect(within(mobileNav).getByRole('link', { name: 'Sản phẩm' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  await user.click(toggleButton)
  expect(toggleButton).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByTestId('mobile-menu-panel')).not.toBeInTheDocument()
})

test('closes the mobile menu after selecting a navigation link', async () => {
  const user = userEvent.setup()
  renderStore('/')

  const toggleButton = screen.getByRole('button', { name: 'Mở menu' })
  await user.click(toggleButton)

  const mobilePanel = screen.getByTestId('mobile-menu-panel')
  await user.click(within(mobilePanel).getByRole('link', { name: 'Sản phẩm' }))

  expect(screen.getByRole('heading', { level: 1, name: 'Danh sách sản phẩm' })).toBeInTheDocument()
  expect(toggleButton).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByTestId('mobile-menu-panel')).not.toBeInTheDocument()
})

test('closes the mobile menu on Escape and returns focus to the toggle button', async () => {
  const user = userEvent.setup()
  renderStore('/')

  const toggleButton = screen.getByRole('button', { name: 'Mở menu' })
  await user.click(toggleButton)

  const mobilePanel = screen.getByTestId('mobile-menu-panel')
  const firstLink = within(mobilePanel).getByRole('link', { name: 'Trang chủ' })
  firstLink.focus()
  expect(firstLink).toHaveFocus()

  await user.keyboard('{Escape}')

  expect(toggleButton).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByTestId('mobile-menu-panel')).not.toBeInTheDocument()
  expect(toggleButton).toHaveFocus()
})

test('allows logging out from the mobile menu when authenticated', async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ message: 'Logout successfully' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
  vi.stubGlobal('fetch', fetchMock)
  setAccessToken('internal-jwt')

  const user = userEvent.setup()
  renderStore('/')

  const toggleButton = screen.getByRole('button', { name: 'Mở menu' })
  await user.click(toggleButton)

  const mobilePanel = screen.getByTestId('mobile-menu-panel')
  await user.click(within(mobilePanel).getByRole('button', { name: 'Đăng xuất' }))

  expect(await screen.findByRole('link', { name: 'Đăng nhập' })).toBeInTheDocument()
  expect(screen.queryByTestId('mobile-menu-panel')).not.toBeInTheDocument()
})
