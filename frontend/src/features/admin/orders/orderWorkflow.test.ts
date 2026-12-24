import {
  allowedNextStatuses,
  canRefundOrder,
  changeOrderStatus,
  refundOrder,
  completeRefund,
} from './orderWorkflow'
import { type AdminOrder } from './types'

const order: AdminOrder = {
  id: 1,
  code: 'BK2612-0001',
  created_at: '2026-12-19T02:00:00Z',
  status: 'paid',
  payment: { status: 'paid' },
  user: { id: 1, username: 'demo', email: 'demo@example.test' },
  contact_email: 'demo@example.test',
  shipping_address: {
    recipient: 'Khách mẫu',
    ward: 'Phường mẫu',
    phone: '0000000000',
    line: 'Địa chỉ mẫu',
    district: 'Quận mẫu',
    province: 'TP. Hồ Chí Minh',
  },
  items: [
    { id: 'i', product_name: 'Xe đạp', variant_label: 'M', unit_price: 1000000, quantity: 2 },
  ],
  subtotal: 2000000,
  discount: 100000,
  shipping_fee: 50000,
  total: 1950000,
  note: '',
  history: [
    {
      from_status: null,
      to_status: 'pending_payment',
      changed_by: 'Hệ thống',
      created_at: '2026-12-19T02:00:00Z',
    },
    {
      from_status: 'pending_payment',
      to_status: 'paid',
      changed_by: 'Hệ thống',
      created_at: '2026-12-19T02:10:00Z',
    },
  ],
}
const now = new Date('2026-12-20T03:00:00Z')

test('permits only the next shipment step and cancellation before payment', () => {
  expect(allowedNextStatuses('pending_payment')).toEqual(['cancelled'])
  expect(allowedNextStatuses('paid')).toEqual(['processing'])
  expect(allowedNextStatuses('processing')).toEqual(['shipping'])
  expect(allowedNextStatuses('shipping')).toEqual(['delivered'])
  for (const status of ['delivered', 'cancelled', 'refunding', 'refunded'] as const)
    expect(allowedNextStatuses(status)).toEqual([])
})

test('immutably records each valid state transition and rejects skipping, repetition or marking paid', () => {
  const result = changeOrderStatus(order, 'processing', now)
  expect(result.status).toBe('processing')
  expect(result.history.at(-1)).toEqual({
    from_status: 'paid',
    to_status: 'processing',
    changed_by: 'Admin (demo)',
    created_at: now.toISOString(),
  })
  expect(order.status).toBe('paid')
  expect(order.history).toHaveLength(2)
  expect(() => changeOrderStatus(order, 'delivered', now)).toThrow()
  expect(() => changeOrderStatus(result, 'processing', now)).toThrow()
  expect(() =>
    changeOrderStatus(
      { ...order, status: 'pending_payment', payment: { status: 'unpaid' } },
      'paid',
      now,
    ),
  ).toThrow()
  expect(() => changeOrderStatus(result, 'cancelled', now)).toThrow()
})

test('refunds only once via refunding with the full total', () => {
  const pending = refundOrder(order, now)
  expect(pending.status).toBe('refunding')
  expect(canRefundOrder(pending)).toBe(false)
  expect(() => refundOrder(pending, now)).toThrow()
  const refunded = completeRefund(pending, now)
  expect(refunded).toMatchObject({
    status: 'refunded',
    payment: { status: 'refunded' },
    total: 1950000,
  })
  expect(refunded.history.at(-1)).toMatchObject({ from_status: 'refunding', to_status: 'refunded' })
  expect(canRefundOrder(refunded)).toBe(false)
  expect(() => refundOrder(refunded, now)).toThrow()
  const unpaid = {
    ...order,
    status: 'pending_payment' as const,
    payment: { status: 'unpaid' as const },
  }
  expect(canRefundOrder(unpaid)).toBe(false)
  expect(() => refundOrder(unpaid, now)).toThrow()
})

test('rejects paid cancellation and refunds after dispatch or cancellation', () => {
  for (const status of ['paid', 'processing'] as const) {
    expect(() => changeOrderStatus({ ...order, status }, 'cancelled')).toThrow()
    expect(canRefundOrder({ ...order, status })).toBe(true)
  }
  for (const status of ['shipping', 'cancelled', 'delivered'] as const) {
    expect(canRefundOrder({ ...order, status })).toBe(false)
    expect(() => refundOrder({ ...order, status })).toThrow()
  }
})

test('permits cancellation for an unpaid order and blocks duplicate refund completion', () => {
  const unpaid = {
    ...order,
    status: 'pending_payment' as const,
    payment: { status: 'unpaid' as const },
  }
  expect(changeOrderStatus(unpaid, 'cancelled', now)).toMatchObject({
    status: 'cancelled',
    payment: { status: 'unpaid' },
  })
  expect(() => completeRefund(order, now)).toThrow()
  expect(() => completeRefund(completeRefund(refundOrder(order, now), now), now)).toThrow()
})
