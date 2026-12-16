import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'

import App from './App'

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

test.each([
  ['/products', 'Danh sách sản phẩm'],
  ['/products?q=xe', 'Danh sách sản phẩm'],
  ['/products/xe-dap-mau', 'Chi tiết sản phẩm'],
  ['/cart', 'Giỏ hàng'],
  ['/checkout', 'Thanh toán'],
])('shows the correct page at %s', (path, title) => {
  renderPage(path)
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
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
