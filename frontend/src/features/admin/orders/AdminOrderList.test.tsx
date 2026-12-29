import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { AdminOrderList } from './AdminOrderList'
import * as ordersApi from './api'
import { getMockAdminOrders } from './mock'
import type { AdminOrderResult } from './types'

vi.mock('./mock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./mock')>()
  return { ...actual, getMockAdminOrders: vi.fn(actual.getMockAdminOrders) }
})
beforeEach(async () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const actual = await vi.importActual<typeof import('./mock')>('./mock')
  vi.mocked(getMockAdminOrders).mockReset().mockImplementation(actual.getMockAdminOrders)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminOrderList />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

test('renders the first ten orders with status, payment and links to details', async () => {
  renderList()
  expect(screen.getByRole('heading', { name: 'Đơn hàng' })).toBeInTheDocument()
  const table = await screen.findByRole('table')
  expect(within(table).getAllByRole('row')).toHaveLength(11)
  for (const name of [
    'Mã đơn',
    'Ngày tạo',
    'Khách hàng',
    'Tổng tiền',
    'Trạng thái',
    'Thanh toán',
    'Thao tác',
  ])
    expect(within(table).getByRole('columnheader', { name })).toBeInTheDocument()
  const row = within(table).getByRole('row', { name: /BK2612-0001/ })
  expect(within(row).getByText('7.640.000đ')).toBeInTheDocument()
  expect(within(row).getByText('Chờ thanh toán')).toBeInTheDocument()
  expect(within(row).getByText('Chưa thanh toán')).toBeInTheDocument()
  expect(within(row).getByRole('link', { name: 'Xem đơn BK2612-0001' })).toHaveAttribute(
    'href',
    '/admin/orders/1',
  )
  expect(screen.getByRole('region', { name: 'Bảng danh sách đơn hàng' })).toHaveAttribute(
    'tabindex',
    '0',
  )
  expect(screen.getByText('Dữ liệu demo')).toBeInTheDocument()
  expect(screen.getByText('Hiển thị 1–10 / 15 đơn hàng')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()
})

test('changes page, applies search and status, validates date range, and resets', async () => {
  const user = userEvent.setup()
  renderList()
  await screen.findByText('Hiển thị 1–10 / 15 đơn hàng')
  await user.click(screen.getByRole('button', { name: 'Trang sau' }))
  expect(await screen.findByText('Hiển thị 11–15 / 15 đơn hàng')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
  await user.click(screen.getByLabelText('Tìm kiếm'))
  await user.paste('khach mau 02')
  await user.selectOptions(screen.getByLabelText('Trạng thái'), 'paid')
  fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-21' } })
  fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-12-20' } })
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.',
  )
  expect(screen.getByText('Hiển thị 11–15 / 15 đơn hàng')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '' } })
  fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '' } })
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByText('Hiển thị 1–1 / 1 đơn hàng')).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /BK2612-0002/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Đặt lại' }))
  expect(await screen.findByText('Hiển thị 1–10 / 15 đơn hàng')).toBeInTheDocument()
  expect(screen.getByLabelText('Tìm kiếm')).toHaveValue('')
})

test('shows an empty result with disabled pagination and usable filters', async () => {
  const user = userEvent.setup()
  renderList()
  await screen.findByRole('table')
  await user.click(screen.getByLabelText('Tìm kiếm'))
  await user.paste('not-found')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByText('Không tìm thấy đơn hàng phù hợp.')).toBeInTheDocument()
  expect(screen.getByText('0 đơn hàng')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Đặt lại' }))
  expect(await screen.findByRole('table')).toBeInTheDocument()
})

test('announces loading and retries a failed request', async () => {
  const user = userEvent.setup()
  let reject!: (error: Error) => void
  vi.mocked(getMockAdminOrders).mockReturnValueOnce(
    new Promise<AdminOrderResult>((_, fail) => {
      reject = fail
    }),
  )
  renderList()
  expect(screen.getByText('Đang tải đơn hàng…')).toBeInTheDocument()
  reject(new Error('Unavailable'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải danh sách đơn hàng.')
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(await screen.findByRole('table')).toBeInTheDocument()
})

test('production loads orders from the real API without loading mock data', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  vi.spyOn(ordersApi, 'listAdminOrders').mockResolvedValueOnce({
    items: [
      {
        id: 101,
        code: 'BK2612-0101',
        created_at: '2026-12-25T10:00:00+07:00',
        status: 'pending_payment',
        payment_status: 'pending',
        total: 5_000_000,
        contact_email: 'real@example.com',
        recipient: 'Nguyễn Văn A',
      },
    ],
    total: 1,
    page: 1,
    page_size: 10,
  })
  renderList()
  expect(await screen.findByRole('row', { name: /BK2612-0101/ })).toBeInTheDocument()
  expect(screen.queryByText('Dữ liệu demo')).not.toBeInTheDocument()
  expect(getMockAdminOrders).not.toHaveBeenCalled()
})
