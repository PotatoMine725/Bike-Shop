import { resetDemoOrders } from './mock'
import {
  filterAdminOrders,
  getMockAdminOrder,
  getMockAdminOrders,
  changeMockOrderStatus,
  refundMockOrder,
} from './mock'
import { businessOrderDate, validOrderDateRange } from './dates'
import { defaultOrderQuery, type AdminOrder } from './types'

const order = (
  id: number,
  created_at: string,
  status: AdminOrder['status'] = 'paid',
): AdminOrder => ({
  id,
  code: `BK-${id}`,
  created_at,
  status,
  payment: { status: status === 'pending_payment' ? 'unpaid' : 'paid' },
  user: { id: 1, username: 'demo', email: 'demo@example.test' },
  contact_email: 'demo@example.test',
  shipping_address: {
    recipient: 'Khách Đường Trường',
    ward: 'Phường mẫu',
    phone: '0000000000',
    line: 'Địa chỉ mẫu',
    district: 'Quận mẫu',
    province: 'TP. Hồ Chí Minh',
  },
  items: [
    { id: 'i', product_name: 'Xe đạp', variant_label: 'M', unit_price: 1000000, quantity: 1 },
  ],
  subtotal: 1000000,
  discount: 0,
  shipping_fee: 0,
  total: 1000000,
  note: '',
  history: [],
})

beforeEach(() => resetDemoOrders())

test('filters inclusive business dates in UTC+7 and combines status and normalized search', () => {
  const rows = [
    order(1, '2026-12-19T16:59:59Z'),
    order(2, '2026-12-19T17:00:00Z'),
    order(3, '2026-12-20T02:00:00Z', 'shipping'),
  ]
  expect(businessOrderDate(rows[0].created_at)).toBe('2026-12-19')
  expect(businessOrderDate(rows[1].created_at)).toBe('2026-12-20')
  const query = {
    ...defaultOrderQuery,
    q: ' KHACH DUONG TRUONG ',
    status: 'paid' as const,
    date_from: '2026-12-20',
    date_to: '2026-12-20',
  }
  expect(filterAdminOrders(rows, query).items.map((item) => item.id)).toEqual([2])
  expect(
    filterAdminOrders(rows, { ...defaultOrderQuery, q: 'bk-3' }).items.map((item) => item.id),
  ).toEqual([3])
  expect(
    filterAdminOrders(rows, {
      ...defaultOrderQuery,
      q: 'DEMO@EXAMPLE.TEST',
      date_from: '2026-12-20',
    }).total,
  ).toBe(2)
  expect(validOrderDateRange('2026-12-20', '2026-12-20')).toBe(true)
  expect(validOrderDateRange('2026-12-21', '2026-12-20')).toBe(false)
})

test('sorts newest first before paginating and leaves source data unchanged', () => {
  const rows = Array.from({ length: 14 }, (_, i) =>
    order(i + 1, `2026-12-${String(i + 1).padStart(2, '0')}T03:00:00Z`),
  )
  expect(filterAdminOrders(rows, defaultOrderQuery).items.map((item) => item.id)).toEqual([
    14, 13, 12, 11, 10, 9, 8, 7, 6, 5,
  ])
  expect(filterAdminOrders(rows, { ...defaultOrderQuery, page: 2 })).toMatchObject({
    total: 14,
    page: 2,
    items: rows
      .slice(0, 4)
      .reverse()
      .map(({ id }) => ({ id })),
  })
  expect(rows[0].id).toBe(1)
  expect(filterAdminOrders(rows, { ...defaultOrderQuery, q: 'missing' })).toEqual({
    items: [],
    total: 0,
    page: 1,
    page_size: 10,
  })
})

test('demo list covers all statuses, has consistent totals, and detail matches the list', async () => {
  const first = await getMockAdminOrders(defaultOrderQuery)
  const second = await getMockAdminOrders({ ...defaultOrderQuery, page: 2 })
  const rows = [...first.items, ...second.items]
  expect(first.items).toHaveLength(10)
  expect(first.total).toBe(15)
  expect(new Set(rows.map((item) => item.status)).size).toBe(8)
  for (const item of rows) {
    const detail = (await getMockAdminOrder(item.id))!
    expect(Object.keys(item).sort()).toEqual(
      [
        'id',
        'code',
        'created_at',
        'status',
        'payment_status',
        'total',
        'contact_email',
        'recipient',
      ].sort(),
    )
    expect(detail).toMatchObject({
      id: item.id,
      code: item.code,
      status: item.status,
      total: item.total,
      contact_email: item.contact_email,
      payment: { status: item.payment_status },
      shipping_address: { recipient: item.recipient, ward: expect.any(String) },
    })
    expect(detail.subtotal).toBe(
      detail.items.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
    )
    expect(item.total).toBe(detail.subtotal - detail.discount + detail.shipping_fee)
    expect(detail.history.at(-1)?.to_status).toBe(item.status)
  }
  expect(await getMockAdminOrder(9999)).toBeNull()
})

test('updates list and detail from one fixture, rejects invalid duplicate transitions and refunds', async () => {
  const orders = await getMockAdminOrders({ ...defaultOrderQuery, status: 'paid' })
  const selected = orders.items[0]
  expect(await changeMockOrderStatus(selected.id, 'processing')).toMatchObject({
    status: 'processing',
  })
  expect(
    (await getMockAdminOrders({ ...defaultOrderQuery, status: 'paid' })).items.some(
      (item) => item.id === selected.id,
    ),
  ).toBe(false)
  expect(await getMockAdminOrder(selected.id)).toMatchObject({ status: 'processing' })
  await expect(changeMockOrderStatus(selected.id, 'processing')).rejects.toThrow()
  const refunded = await refundMockOrder(selected.id)
  expect(refunded).toMatchObject({
    status: 'refunded',
    payment: { status: 'refunded' },
    total: selected.total,
  })
  await expect(refundMockOrder(selected.id)).rejects.toThrow()
})
