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
  id: string,
  created_at: string,
  status: AdminOrder['status'] = 'paid',
): AdminOrder => ({
  id,
  code: `BK-${id}`,
  created_at,
  status,
  payment_state: status === 'pending_payment' ? 'unpaid' : 'paid',
  payment_method: 'stripe',
  refund_amount: 0,
  customer: { name: 'Khách Đường Trường', email: 'demo@example.test' },
  shipping_address: {
    recipient: 'Khách mẫu',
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

test('filters inclusive business dates in UTC+7 and combines status and normalized search', () => {
  const rows = [
    order('a', '2026-12-19T16:59:59Z'),
    order('b', '2026-12-19T17:00:00Z'),
    order('c', '2026-12-20T02:00:00Z', 'shipping'),
  ]
  expect(businessOrderDate(rows[0].created_at)).toBe('2026-12-19')
  expect(businessOrderDate(rows[1].created_at)).toBe('2026-12-20')
  const query = {
    ...defaultOrderQuery,
    q: ' KHACH DUONG TRUONG ',
    status: 'paid' as const,
    from: '2026-12-20',
    to: '2026-12-20',
  }
  expect(filterAdminOrders(rows, query).items.map((item) => item.id)).toEqual(['b'])
  expect(
    filterAdminOrders(rows, { ...defaultOrderQuery, q: 'bk-c' }).items.map((item) => item.id),
  ).toEqual(['c'])
  expect(
    filterAdminOrders(rows, { ...defaultOrderQuery, q: 'DEMO@EXAMPLE.TEST', from: '2026-12-20' })
      .total,
  ).toBe(2)
  expect(validOrderDateRange('2026-12-20', '2026-12-20')).toBe(true)
  expect(validOrderDateRange('2026-12-21', '2026-12-20')).toBe(false)
})

test('sorts newest first before paginating and leaves source data unchanged', () => {
  const rows = Array.from({ length: 14 }, (_, i) =>
    order(String(i + 1), `2026-12-${String(i + 1).padStart(2, '0')}T03:00:00Z`),
  )
  expect(filterAdminOrders(rows, defaultOrderQuery).items.map((item) => item.id)).toEqual([
    '14',
    '13',
    '12',
    '11',
    '10',
    '9',
    '8',
    '7',
    '6',
    '5',
  ])
  expect(filterAdminOrders(rows, { ...defaultOrderQuery, page: 2 })).toMatchObject({
    total: 14,
    page: 2,
    items: rows.slice(0, 4).reverse(),
  })
  expect(rows[0].id).toBe('1')
  expect(filterAdminOrders(rows, { ...defaultOrderQuery, q: 'missing' })).toEqual({
    items: [],
    total: 0,
    page: 1,
    size: 10,
  })
})

test('demo list covers all statuses, has consistent totals, and detail matches the list', async () => {
  const first = await getMockAdminOrders(defaultOrderQuery)
  const second = await getMockAdminOrders({ ...defaultOrderQuery, page: 2 })
  const rows = [...first.items, ...second.items]
  expect(first.items).toHaveLength(10)
  expect(first.total).toBe(15)
  expect(new Set(rows.map((item) => item.status)).size).toBe(7)
  for (const item of rows) {
    expect(item.subtotal).toBe(
      item.items.reduce((sum, line) => sum + line.unit_price * line.quantity, 0),
    )
    expect(item.total).toBe(item.subtotal - item.discount + item.shipping_fee)
    expect(item.history.at(-1)?.to_status).toBe(item.status)
    expect(await getMockAdminOrder(item.id)).toEqual(item)
  }
  expect(await getMockAdminOrder('missing')).toBeNull()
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
    payment_state: 'refunded',
    refund_amount: selected.total,
  })
  await expect(refundMockOrder(selected.id)).rejects.toThrow()
})
