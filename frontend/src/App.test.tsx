import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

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
])('shows the correct page at %s', (path, title) => {
  renderPage(path)
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument()
})
