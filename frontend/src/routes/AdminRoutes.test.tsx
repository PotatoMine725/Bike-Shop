import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import App from '@/App'

function renderPage(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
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

test('keeps the storefront home inside its original layout', () => {
  renderPage('/')

  expect(screen.getByRole('main')).toHaveTextContent('Xe đạp, linh kiện và phụ kiện')
  expect(screen.getByRole('heading', { level: 1, name: 'Bike Shop' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Trang chủ' })).toHaveAttribute('href', '/')
  expect(screen.queryByRole('navigation', { name: 'Điều hướng quản trị' })).not.toBeInTheDocument()
})
