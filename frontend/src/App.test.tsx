import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'

import App from './App'
import { clearAccessToken, setAccessToken } from './features/auth/session'
import { SESSION_KEY } from './features/chat/session'
import { messages } from './lib/messages'

function renderPage(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

test('renders app name', () => {
  renderPage()
  expect(screen.getByRole('heading', { name: 'Bike Shop' })).toBeInTheDocument()
})

test('renders the home page in a single storefront layout', () => {
  renderPage()
  expect(screen.getByRole('navigation')).toBeInTheDocument()
  expect(screen.getByRole('main')).toHaveTextContent('Xe đạp, linh kiện và phụ kiện')
  expect(screen.getByRole('link', { name: 'Trang chủ' })).toHaveAttribute('href', '/')
})

afterEach(() => {
  vi.restoreAllMocks()
  clearAccessToken()
  localStorage.removeItem(SESSION_KEY)
})

test.each([
  ['/', 'Bike Shop'],
  ['/products', 'Danh sách sản phẩm'],
  ['/products?q=xe', 'Danh sách sản phẩm'],
  ['/products/xe-dap-mau', 'Chi tiết sản phẩm'],
  ['/cart', 'Giỏ hàng'],
  ['/checkout', 'Thanh toán'],
  ['/login', 'Đăng nhập'],
  ['/register', 'Đăng ký'],
  ['/forgot-password', 'Quên mật khẩu'],
  ['/reset-password', 'Đặt lại mật khẩu'],
  ['/reset-password?token=test-value', 'Đặt lại mật khẩu'],
  ['/auth/callback', 'Đang xử lý đăng nhập'],
  ['/auth/callback?code=test-value', 'Đang xử lý đăng nhập'],
  ['/account', 'Tài khoản cá nhân'],
  ['/account/orders', 'Đơn hàng của tôi'],
])('shows the correct page at %s', async (path, title) => {
  const fetchRequest = vi.spyOn(window, 'fetch').mockRejectedValue(new Error('Unexpected fetch'))
  const xhrSend = vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(() => {})

  renderPage(path)
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  expect(screen.getByRole('navigation')).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Mở trợ lý chat' })).toBeInTheDocument()
  expect(screen.getByRole('main')).not.toHaveTextContent('test-value')
  expect(fetchRequest).not.toHaveBeenCalled()
  expect(xhrSend).not.toHaveBeenCalled()
})

function HistoryControls() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <output>{pathname}</output>
      <button onClick={() => navigate(-1)}>Back</button>
    </>
  )
}

test('keeps navigation, page content and history in sync', async () => {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <App />
      <HistoryControls />
    </MemoryRouter>,
  )

  function expectPage(path: string, title: string) {
    expect(screen.getByRole('status').textContent).toBe(path)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title)
    expect(screen.getByRole('navigation')).toBeInTheDocument()
    expect(screen.getByRole('link', { current: 'page' })).toHaveAttribute('href', path)
  }

  expectPage('/', 'Bike Shop')
  await user.click(screen.getByRole('link', { name: 'Sản phẩm' }))
  expectPage('/products', 'Danh sách sản phẩm')
  await user.click(screen.getByRole('link', { name: 'Giỏ hàng' }))
  expectPage('/cart', 'Giỏ hàng')
  await user.click(screen.getByRole('button', { name: 'Back' }))
  expectPage('/products', 'Danh sách sản phẩm')
  await user.click(screen.getByRole('link', { name: 'Trang chủ' }))
  expectPage('/', 'Bike Shop')
})

test('shows logout when authenticated and clears the session after server logout', async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ message: 'Logout successfully' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
  vi.stubGlobal('fetch', fetchMock)
  localStorage.setItem(SESSION_KEY, 'chat-session-id')
  setAccessToken('internal-jwt')

  renderPage()

  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: messages.logout }))

  expect(await screen.findByRole('link', { name: messages.login })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: messages.logout })).not.toBeInTheDocument()
  expect(localStorage.getItem('access_token')).toBeNull()
  expect(localStorage.getItem(SESSION_KEY)).toBeNull()
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/auth/logout',
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer internal-jwt' }),
    }),
  )
})

test('logout closes and resets the open chat widget', async () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/api/auth/logout'
        ? json({ message: 'Logout successfully' })
        : url.endsWith('/sessions')
          ? json({ id: 'new-session' })
          : json({}, 404),
    ),
  )
  setAccessToken('internal-jwt')
  renderPage()

  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Mở trợ lý chat' }))
  expect(await screen.findByRole('textbox', { name: 'Nhập tin nhắn' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: messages.logout }))

  expect(await screen.findByRole('link', { name: messages.login })).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: 'Nhập tin nhắn' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Mở trợ lý chat' })).toBeInTheDocument()
})

test('shows login instead of logout when unauthenticated', () => {
  clearAccessToken()
  renderPage()

  expect(screen.getByRole('link', { name: messages.login })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: messages.logout })).not.toBeInTheDocument()
})

test.each(['/khong-ton-tai', '/products/xe-dap-mau/khac'])(
  'offers a way home from the 404 page at %s',
  async (path) => {
    const user = userEvent.setup()
    renderPage(path)
    expect(screen.getByRole('heading', { name: '404 — Không tìm thấy trang' })).toBeInTheDocument()
    const homeLink = screen.getByRole('link', { name: 'Về trang chủ' })
    expect(homeLink).toHaveAttribute('href', '/')
    await user.click(homeLink)
    expect(screen.getByRole('heading', { name: 'Bike Shop' })).toBeInTheDocument()
  },
)
