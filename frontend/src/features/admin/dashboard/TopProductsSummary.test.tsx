import { render, screen, within } from '@testing-library/react'

import { TopProductsSummary } from './TopProductsSummary'

test('shows the ranked products and their formatted sales counts', () => {
  render(
    <TopProductsSummary
      products={[
        { product_id: 'bike-1', product_name: 'Xe đạp Road', quantity_sold: 1234 },
        { product_id: 'bike-2', product_name: 'Xe đạp MTB', quantity_sold: 12 },
      ]}
    />,
  )

  const section = screen.getByRole('region', { name: 'Sản phẩm bán chạy' })
  const scrollRegion = within(section).getByRole('region', { name: 'Bảng sản phẩm bán chạy' })
  expect(scrollRegion).toHaveAttribute('tabindex', '0')
  const table = within(scrollRegion).getByRole('table')
  expect(within(table).getByRole('columnheader', { name: 'Sản phẩm' })).toBeInTheDocument()
  expect(within(table).getByRole('columnheader', { name: 'Đã bán' })).toBeInTheDocument()
  const rows = within(table).getAllByRole('row')
  expect(rows).toHaveLength(3)
  expect(within(rows[1]).getByRole('rowheader', { name: 'Xe đạp Road' })).toBeInTheDocument()
  expect(within(rows[1]).getByRole('cell', { name: '1.234' })).toBeInTheDocument()
  expect(within(rows[2]).getByRole('rowheader', { name: 'Xe đạp MTB' })).toBeInTheDocument()
  expect(within(rows[2]).getByRole('cell', { name: '12' })).toBeInTheDocument()
})

test('shows an empty sales message without an empty table', () => {
  render(<TopProductsSummary products={[]} />)

  const section = screen.getByRole('region', { name: 'Sản phẩm bán chạy' })
  expect(
    within(section).getByText('Chưa có sản phẩm bán trong khoảng thời gian này.'),
  ).toBeInTheDocument()
  expect(within(section).queryByRole('table')).not.toBeInTheDocument()
})
