import {
  allowedNextStatuses,
  canRefundOrder,
  changeOrderStatus,
  refundOrder,
} from './orderWorkflow'
import { type AdminOrder } from './types'

const order: AdminOrder = {
  id: 'a',
  code: 'BK2612-0001',
  created_at: '2026-12-19T02:00:00Z',
  status: 'paid',
  payment_state: 'paid',
  payment_method: 'stripe',
  refund_amount: 0,
  customer: { name: 'Khách mẫu', email: 'demo@example.test' },
  shipping_address: {
    recipient: 'Khách mẫu',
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

test('permits only the next shipment step and cancellation before shipping', () => {
  expect(allowedNextStatuses('pending_payment')).toEqual(['cancelled'])
  expect(allowedNextStatuses('paid')).toEqual(['processing', 'cancelled'])
  expect(allowedNextStatuses('processing')).toEqual(['shipping', 'cancelled'])
  expect(allowedNextStatuses('shipping')).toEqual(['delivered'])
  for (const status of ['delivered', 'cancelled', 'refunded'] as const)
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
      { ...order, status: 'pending_payment', payment_state: 'unpaid' },
      'paid',
      now,
    ),
  ).toThrow()
  expect(changeOrderStatus(result, 'cancelled', now).payment_state).toBe('paid')
})

test('refunds a captured payment once, including a cancelled paid order, with the exact total', () => {
  const cancelled = changeOrderStatus(order, 'cancelled', now)
  expect(canRefundOrder(cancelled)).toBe(true)
  const refunded = refundOrder(cancelled, now)
  expect(refunded).toMatchObject({
    status: 'refunded',
    payment_state: 'refunded',
    refund_amount: 1950000,
    total: 1950000,
  })
  expect(refunded.history.at(-1)).toMatchObject({ from_status: 'cancelled', to_status: 'refunded' })
  expect(canRefundOrder(refunded)).toBe(false)
  expect(() => refundOrder(refunded, now)).toThrow()
  const unpaid = { ...order, status: 'pending_payment' as const, payment_state: 'unpaid' as const }
  expect(canRefundOrder(unpaid)).toBe(false)
  expect(() => refundOrder(unpaid, now)).toThrow()
})
