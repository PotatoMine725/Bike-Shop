import { render, screen, within } from '@testing-library/react'

import { DashboardSummary } from './DashboardSummary'

test('shows the revenue, total orders, and demo data label', () => {
  render(<DashboardSummary revenue={12_500_000} totalOrders={1_234} isDemo />)

  const summary = screen.getByRole('region', { name: 'Kết quả kinh doanh' })
  expect(within(summary).getByText('Doanh thu')).toBeInTheDocument()
  expect(within(summary).getByText('12.500.000đ')).toBeInTheDocument()
  expect(within(summary).getByText('Tổng đơn hàng')).toBeInTheDocument()
  expect(within(summary).getByText('1.234')).toBeInTheDocument()
  expect(within(summary).getByText('Dữ liệu demo')).toBeInTheDocument()
})

test('shows zero values when the selected period has no orders', () => {
  render(<DashboardSummary revenue={0} totalOrders={0} isDemo />)

  expect(screen.getByText('0đ')).toBeInTheDocument()
  expect(screen.getByText('0')).toBeInTheDocument()
})

test('only labels the statistics as demo when the source is a fixture', () => {
  render(<DashboardSummary revenue={5_000_000} totalOrders={2} isDemo={false} />)

  expect(screen.queryByText('Dữ liệu demo')).not.toBeInTheDocument()
  expect(screen.getByText('5.000.000đ')).toBeInTheDocument()
})
