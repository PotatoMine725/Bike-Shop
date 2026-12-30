import { render, screen, within } from '@testing-library/react'

import { OrderStatusSummary } from './OrderStatusSummary'

test('shows each order status with its corresponding count', () => {
  render(
    <OrderStatusSummary
      counts={{
        pending_payment: 2,
        paid: 7,
        processing: 3,
        shipping: 4,
        delivered: 1_234,
        cancelled: 0,
        refunding: 5,
        refunded: 1,
      }}
    />,
  )

  const section = screen.getByRole('region', { name: 'Đơn hàng theo trạng thái' })
  const table = within(section).getByRole('table')
  expect(within(table).getByRole('columnheader', { name: 'Trạng thái' })).toBeInTheDocument()
  expect(within(table).getByRole('columnheader', { name: 'Số đơn' })).toBeInTheDocument()

  const expected = [
    ['Chờ thanh toán', '2'],
    ['Đã thanh toán', '7'],
    ['Đang xử lý', '3'],
    ['Đang giao', '4'],
    ['Đã giao', '1.234'],
    ['Đã huỷ', '0'],
    ['Đang hoàn tiền', '5'],
    ['Đã hoàn tiền', '1'],
  ] as const

  for (const [label, count] of expected) {
    const row = within(table).getByRole('row', { name: new RegExp(label) })
    expect(within(row).getByRole('rowheader', { name: label })).toBeInTheDocument()
    expect(within(row).getByRole('cell', { name: count })).toBeInTheDocument()
  }
  expect(within(table).getAllByRole('row')).toHaveLength(9)
})

test('keeps all eight statuses visible when there are no orders', () => {
  render(
    <OrderStatusSummary
      counts={{
        pending_payment: 0,
        paid: 0,
        processing: 0,
        shipping: 0,
        delivered: 0,
        cancelled: 0,
        refunding: 0,
        refunded: 0,
      }}
    />,
  )

  const table = screen.getByRole('table')
  expect(within(table).getAllByRole('rowheader')).toHaveLength(8)
  expect(within(table).getAllByRole('cell', { name: '0' })).toHaveLength(8)
})
