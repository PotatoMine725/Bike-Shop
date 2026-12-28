import { resetDemoOrders } from './mock'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AdminOrderDetail } from './AdminOrderDetail'
import * as ordersApi from './api'
import { changeMockOrderStatus, getMockAdminOrder, refundMockOrder } from './mock'

vi.mock('./mock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./mock')>()
  return {
    ...actual,
    getMockAdminOrder: vi.fn(actual.getMockAdminOrder),
    changeMockOrderStatus: vi.fn(actual.changeMockOrderStatus),
    refundMockOrder: vi.fn(actual.refundMockOrder),
  }
})
beforeEach(async () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const actual = await vi.importActual<typeof import('./mock')>('./mock')
  vi.mocked(getMockAdminOrder).mockReset().mockImplementation(actual.getMockAdminOrder)
  vi.mocked(changeMockOrderStatus).mockReset().mockImplementation(actual.changeMockOrderStatus)
  vi.mocked(refundMockOrder).mockReset().mockImplementation(actual.refundMockOrder)
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

function renderDetail(id: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/admin/orders/${id}`]}>
        <Routes>
          <Route path="/admin/orders/:id" element={<AdminOrderDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { ...view, client }
}

beforeEach(() => resetDemoOrders())

test('shows the order snapshot, totals, customer, shipping information and chronological history', async () => {
  renderDetail('2')
  expect(
    await screen.findByRole('heading', { name: 'Đơn hàng BK2612-0002', level: 1 }),
  ).toBeInTheDocument()
  const merchandise = screen.getByRole('region', { name: 'Sản phẩm trong đơn' })
  expect(within(merchandise).getByText('Xe đạp đường trường Aero R2')).toBeInTheDocument()
  expect(within(merchandise).getByText('Bình nước thể thao 650 ml')).toBeInTheDocument()
  const summary = screen.getByRole('region', { name: 'Tổng kết đơn hàng' })
  expect(
    within(within(summary).getByText('Tổng tiền').parentElement!).getByText('12.640.000đ', {
      exact: true,
    }),
  ).toBeInTheDocument()
  expect(screen.getByText('customer02@example.test')).toBeInTheDocument()
  expect(screen.getByText('Địa chỉ demo 02')).toBeInTheDocument()
  const history = screen.getByRole('region', { name: 'Lịch sử trạng thái' })
  expect(within(history).getAllByRole('listitem')).toHaveLength(2)
  expect(within(history).getByText('Chờ thanh toán → Đã thanh toán')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Về danh sách đơn hàng' })).toHaveAttribute(
    'href',
    '/admin/orders',
  )
})

test('allows only the next processing action, updates detail and history, and removes cancellation after shipping', async () => {
  const user = userEvent.setup()
  renderDetail('8')
  const actions = await screen.findByRole('region', { name: 'Xử lý đơn hàng' })
  await user.click(within(actions).getByRole('button', { name: 'Bắt đầu xử lý' }))
  expect(
    await within(actions).findByRole('button', { name: 'Chuyển sang giao hàng' }),
  ).toBeInTheDocument()
  await user.click(within(actions).getByRole('button', { name: 'Chuyển sang giao hàng' }))
  expect(
    await within(actions).findByRole('button', { name: 'Xác nhận đã giao' }),
  ).toBeInTheDocument()
  expect(within(actions).queryByRole('button', { name: 'Hủy đơn hàng' })).not.toBeInTheDocument()
  await user.click(within(actions).getByRole('button', { name: 'Xác nhận đã giao' }))
  expect(await within(actions).findByText('Đã cập nhật trạng thái đơn hàng.')).toBeInTheDocument()
  const history = screen.getByRole('region', { name: 'Lịch sử trạng thái' })
  expect(within(history).getAllByRole('listitem')).toHaveLength(5)
  expect(within(history).getByText('Đang giao → Đã giao')).toBeInTheDocument()
  expect(changeMockOrderStatus).toHaveBeenCalledTimes(3)
}, 15000)

test('requires cancellation confirmation and prevents refunds on unpaid orders', async () => {
  const user = userEvent.setup()
  renderDetail('1')
  const actions = await screen.findByRole('region', { name: 'Xử lý đơn hàng' })
  const trigger = within(actions).getByRole('button', { name: 'Hủy đơn hàng' })
  expect(within(actions).queryByRole('button', { name: 'Hoàn tiền' })).not.toBeInTheDocument()
  await user.click(trigger)
  const dialog = screen.getByRole('alertdialog', { name: 'Hủy đơn hàng' })
  expect(within(dialog).getByText(/BK2612-0001/)).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Quay lại' })).toHaveFocus()
  await user.click(within(dialog).getByRole('button', { name: 'Quay lại' }))
  expect(trigger).toHaveFocus()
  expect(changeMockOrderStatus).not.toHaveBeenCalled()
  await user.click(trigger)
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận hủy' }),
  )
  expect(
    await within(actions).findByText('Không còn thao tác xử lý cho đơn hàng này.'),
  ).toBeInTheDocument()
  expect(changeMockOrderStatus).toHaveBeenCalledExactlyOnceWith(1, 'cancelled')
  expect(screen.getByText('Chờ thanh toán → Đã hủy')).toBeInTheDocument()
})

test('confirms the exact captured amount, refunds once and updates payment and history', async () => {
  const user = userEvent.setup()
  renderDetail('12')
  const actions = await screen.findByRole('region', { name: 'Xử lý đơn hàng' })
  await user.click(within(actions).getByRole('button', { name: 'Hoàn tiền' }))
  const order = await getMockAdminOrder(12)
  const dialog = screen.getByRole('alertdialog', { name: 'Hoàn tiền đơn hàng' })
  expect(
    within(dialog).getByText(
      new RegExp(new Intl.NumberFormat('vi-VN').format(order!.total).replace(/\./g, '\\.')),
    ),
  ).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Xác nhận hoàn tiền' }))
  expect(
    await within(actions).findByText('Đã hoàn tiền đơn hàng trong bản demo.'),
  ).toBeInTheDocument()
  expect(within(actions).queryByRole('button', { name: 'Hoàn tiền' })).not.toBeInTheDocument()
  expect(screen.getByText('Đang hoàn tiền → Đã hoàn tiền')).toBeInTheDocument()
  expect(refundMockOrder).toHaveBeenCalledExactlyOnceWith(12)
})

test('keeps the previous status and allows retry on a mutation error', async () => {
  const user = userEvent.setup()
  vi.mocked(changeMockOrderStatus).mockRejectedValueOnce(new Error('Unavailable'))
  renderDetail('3')
  const actions = await screen.findByRole('region', { name: 'Xử lý đơn hàng' })
  await user.click(within(actions).getByRole('button', { name: 'Chuyển sang giao hàng' }))
  expect(await within(actions).findByRole('alert')).toHaveTextContent(
    'Không thể cập nhật đơn hàng. Vui lòng thử lại.',
  )
  expect(within(actions).getByRole('button', { name: 'Chuyển sang giao hàng' })).toBeEnabled()
  await user.click(within(actions).getByRole('button', { name: 'Chuyển sang giao hàng' }))
  expect(
    await within(actions).findByRole('button', { name: 'Xác nhận đã giao' }),
  ).toBeInTheDocument()
})

test('shows missing state without management actions and uses real API outside mock mode', async () => {
  const { unmount } = renderDetail('missing')
  expect(await screen.findByText('Không tìm thấy đơn hàng.')).toBeInTheDocument()
  unmount()
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  vi.mocked(getMockAdminOrder).mockClear()
  const getSpy = vi.spyOn(ordersApi, 'getAdminOrder').mockResolvedValueOnce(null)
  renderDetail('2')
  expect(await screen.findByText('Không tìm thấy đơn hàng.')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Xử lý đơn hàng' })).not.toBeInTheDocument()
  expect(getSpy).toHaveBeenCalledExactlyOnceWith(2)
  expect(getMockAdminOrder).not.toHaveBeenCalled()
})

test('locks the order actions while a status update is pending', async () => {
  const actual = await vi.importActual<typeof import('./mock')>('./mock')
  let finish!: () => Promise<void>
  vi.mocked(changeMockOrderStatus).mockImplementationOnce(
    (id, status) =>
      new Promise((resolve) => {
        finish = async () => resolve(await actual.changeMockOrderStatus(id, status))
      }),
  )
  const user = userEvent.setup()
  renderDetail('9')
  const actions = await screen.findByRole('region', { name: 'Xử lý đơn hàng' })
  await user.click(within(actions).getByRole('button', { name: 'Chuyển sang giao hàng' }))
  const pending = within(actions).getByRole('button', { name: 'Đang xử lý…' })
  expect(pending).toBeDisabled()
  expect(within(actions).queryByRole('button', { name: 'Hủy đơn hàng' })).not.toBeInTheDocument()
  expect(within(actions).getByRole('button', { name: 'Hoàn tiền' })).toBeDisabled()
  await user.click(pending)
  expect(changeMockOrderStatus).toHaveBeenCalledTimes(1)
  await act(async () => finish())
  expect(await within(actions).findByRole('button', { name: 'Xác nhận đã giao' })).toBeEnabled()
})

test('closes the confirmation with Escape even when focus leaves the dialog', async () => {
  const user = userEvent.setup()
  renderDetail('1')
  const trigger = await screen.findByRole('button', { name: 'Hủy đơn hàng' })
  await user.click(trigger)
  screen.getByRole('link', { name: 'Về danh sách đơn hàng' }).focus()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
  expect(changeMockOrderStatus).not.toHaveBeenCalled()
})

test('refreshes stale data on a status conflict', async () => {
  vi.mocked(changeMockOrderStatus).mockRejectedValueOnce({
    status: 409,
    code: 'invalid_status_transition',
  })
  renderDetail('3')
  await userEvent
    .setup()
    .click(await screen.findByRole('button', { name: 'Chuyển sang giao hàng' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Trạng thái đơn hàng đã thay đổi')
  await waitFor(() => expect(getMockAdminOrder).toHaveBeenCalledTimes(2))
})

test('shows a gateway failure and refreshes the refund state before retrying', async () => {
  const user = userEvent.setup()
  vi.mocked(refundMockOrder).mockRejectedValueOnce({ status: 502, code: 'payment_provider_error' })
  renderDetail('2')
  await user.click(await screen.findByRole('button', { name: 'Hoàn tiền' }))
  await user.click(screen.getByRole('button', { name: 'Xác nhận hoàn tiền' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Cổng thanh toán')
  await waitFor(() => expect(getMockAdminOrder).toHaveBeenCalledTimes(2))
  expect(refundMockOrder).toHaveBeenCalledTimes(1)
})

test('does not submit another refund for a pending provider response', async () => {
  const user = userEvent.setup()
  const order = await getMockAdminOrder(2)
  vi.mocked(refundMockOrder).mockResolvedValueOnce({ ...order!, status: 'refunding' })
  renderDetail('2')
  await user.click(await screen.findByRole('button', { name: 'Hoàn tiền' }))
  await user.click(screen.getByRole('button', { name: 'Xác nhận hoàn tiền' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Đang hoàn tiền')
  expect(screen.queryByRole('button', { name: 'Hoàn tiền' })).not.toBeInTheDocument()
})

test('keeps the order visible after a failed refresh and retries without stale actions', async () => {
  const user = userEvent.setup()
  const { client } = renderDetail('2')
  const items = await screen.findByRole('region', { name: 'Sản phẩm trong đơn' })
  vi.mocked(getMockAdminOrder).mockRejectedValueOnce(new Error('Offline'))
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['admin', 'orders', 'detail', 2] })
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải chi tiết đơn hàng.')
  expect(items).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Hoàn tiền' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(await screen.findByRole('button', { name: 'Hoàn tiền' })).toBeEnabled()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(getMockAdminOrder).toHaveBeenCalledTimes(3)
})

test('rejects inconsistent detail before exposing shipment or refund controls', async () => {
  const { getMockAdminOrder: loadOrder } = await vi.importActual<typeof import('./mock')>('./mock')
  const order = await loadOrder(2)
  if (!order) throw new Error('Missing paid order fixture')
  vi.mocked(getMockAdminOrder).mockResolvedValueOnce({ ...order, payment: { status: 'unpaid' } })
  renderDetail('2')
  expect(await screen.findByRole('alert')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Bắt đầu xử lý' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Hoàn tiền' })).not.toBeInTheDocument()
})

test('shows a retry refund button in real API mode when status is refunding and stripe_refund_id is null, plus review_reason and system actor', async () => {
  const user = userEvent.setup()
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  const refundingOrder = {
    id: 55,
    code: 'BK2612-0055',
    created_at: '2026-12-25T10:00:00+07:00',
    status: 'refunding' as const,
    total: 9_900_000,
    subtotal: 9_900_000,
    discount: 0,
    shipping_fee: 0,
    contact_email: null,
    note: null,
    user: { id: '550e8400-e29b-41d4-a716-446655440000', username: 'khach55', email: null },
    shipping_address: {
      recipient: 'Nguyễn Văn B',
      phone: '0901234567',
      line: '123 Đường Mẫu',
      ward: 'Phường 1',
      district: null,
      province: 'TP.HCM',
    },
    items: [
      {
        id: 'item-1',
        product_name: 'Xe đạp Road',
        variant_label: 'M / Đen',
        unit_price: 9_900_000,
        quantity: 1,
      },
    ],
    payment: {
      status: 'paid' as const,
      review_reason: 'Stripe timeout before refund id',
      stripe_refund_id: null,
    },
    history: [
      {
        from_status: null,
        to_status: 'pending_payment' as const,
        changed_by: null,
        created_at: '2026-12-25T10:00:00+07:00',
      },
    ],
  }
  vi.spyOn(ordersApi, 'getAdminOrder').mockResolvedValue(refundingOrder)
  const refundSpy = vi.spyOn(ordersApi, 'refundAdminOrder').mockResolvedValueOnce({
    ...refundingOrder,
    payment: { ...refundingOrder.payment, stripe_refund_id: 're_123' },
  })

  renderDetail('55')

  expect(await screen.findByText('Stripe timeout before refund id')).toBeInTheDocument()
  expect(screen.getByText('Hệ thống')).toBeInTheDocument()
  const retryButton = screen.getByRole('button', { name: 'Thử lại' })
  await user.click(retryButton)
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận hoàn tiền' }),
  )
  expect(refundSpy).toHaveBeenCalledExactlyOnceWith(55)
  expect(getMockAdminOrder).not.toHaveBeenCalled()
})
