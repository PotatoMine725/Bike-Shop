import { render, screen, within } from '@testing-library/react'

import { LowStockSummary } from './LowStockSummary'

test('shows each variant SKU, current stock and explicit alert status', () => {
  render(
    <LowStockSummary
      variants={[
        { sku: 'ROAD-M-BLK', product_name: 'Xe đạp Road', variant_label: 'M / Đen', stock: 0 },
        { sku: 'MTB-L-RED', product_name: 'Xe đạp MTB', variant_label: 'L / Đỏ', stock: 5 },
      ]}
    />,
  )

  const section = screen.getByRole('region', { name: 'Cảnh báo tồn kho' })
  expect(within(section).getByText('Tồn kho hiện tại')).toBeInTheDocument()
  const scrollRegion = within(section).getByRole('region', { name: 'Bảng cảnh báo tồn kho' })
  expect(scrollRegion).toHaveAttribute('tabindex', '0')
  const table = within(scrollRegion).getByRole('table')
  expect(within(table).getByRole('columnheader', { name: 'SKU' })).toBeInTheDocument()
  expect(within(table).getByRole('columnheader', { name: 'Sản phẩm' })).toBeInTheDocument()
  expect(within(table).getByRole('columnheader', { name: 'Tồn kho' })).toBeInTheDocument()
  const rows = within(table).getAllByRole('row')
  expect(rows).toHaveLength(3)
  expect(within(rows[1]).getByRole('rowheader', { name: 'ROAD-M-BLK' })).toBeInTheDocument()
  expect(within(rows[1]).getByText('Xe đạp Road')).toBeInTheDocument()
  expect(within(rows[1]).getByText('M / Đen')).toBeInTheDocument()
  expect(within(rows[1]).getByText('0')).toBeInTheDocument()
  expect(within(rows[1]).getByText('Hết hàng')).toBeInTheDocument()
  expect(within(rows[2]).getByRole('rowheader', { name: 'MTB-L-RED' })).toBeInTheDocument()
  expect(within(rows[2]).getByText('Xe đạp MTB')).toBeInTheDocument()
  expect(within(rows[2]).getByText('L / Đỏ')).toBeInTheDocument()
  expect(within(rows[2]).getByText('5')).toBeInTheDocument()
  expect(within(rows[2]).getByText('Sắp hết hàng')).toBeInTheDocument()
})

test('shows an empty inventory alert message independently of the sales data', () => {
  render(<LowStockSummary variants={[]} />)

  const section = screen.getByRole('region', { name: 'Cảnh báo tồn kho' })
  expect(within(section).getByText('Không có SKU cần bổ sung tồn kho.')).toBeInTheDocument()
  expect(within(section).queryByRole('table')).not.toBeInTheDocument()
})
