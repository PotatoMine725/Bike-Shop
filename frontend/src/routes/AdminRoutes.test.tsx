import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useNavigate } from 'react-router-dom'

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

const managementRoutes = [
  ['/admin/products', 'Sản phẩm'],
  ['/admin/orders', 'Đơn hàng'],
  ['/admin/users', 'Người dùng'],
] as const

test.each(managementRoutes)('renders the management page at %s', async (path, title) => {
  renderPage(path)

  expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
  const navigation = screen.getByRole('navigation', { name: 'Điều hướng quản trị' })
  const activeLink = within(navigation).getByRole('link', { name: title, current: 'page' })
  expect(activeLink).toHaveAttribute('href', path)
  expect(within(navigation).getByRole('link', { name: 'Tổng quan' })).not.toHaveAttribute(
    'aria-current',
  )
})

function HistoryBack() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>Back</button>
}

test('keeps sidebar navigation and browser history in sync', async () => {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <App />
      <HistoryBack />
    </MemoryRouter>,
  )
  const navigation = await screen.findByRole('navigation', { name: 'Điều hướng quản trị' })

  for (const [path, title] of managementRoutes) {
    await user.click(within(navigation).getByRole('link', { name: title }))
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
    expect(within(navigation).getByRole('link', { current: 'page' })).toHaveAttribute('href', path)
  }

  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Đơn hàng' })).toBeInTheDocument()
  await user.click(within(navigation).getByRole('link', { name: 'Tổng quan' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument()
  expect(within(navigation).getByRole('link', { current: 'page' })).toHaveAttribute(
    'href',
    '/admin',
  )
})

test('offers functional quick links from the overview', async () => {
  const user = userEvent.setup()
  renderPage('/admin')
  await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })
  const main = screen.getByRole('main')

  for (const [path, title] of managementRoutes) {
    expect(within(main).getByRole('link', { name: new RegExp(title) })).toHaveAttribute(
      'href',
      path,
    )
  }

  await user.click(within(main).getByRole('link', { name: /Sản phẩm/ }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Sản phẩm' })).toBeInTheDocument()
})
