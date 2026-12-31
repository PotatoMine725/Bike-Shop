import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { apiClient } from '@/api/client'

import { DashboardStatsView } from './DashboardStatsView'
import { getMockDashboardStats } from './mock'
import type { DashboardStats } from './types'

vi.mock('./mock', () => ({ getMockDashboardStats: vi.fn() }))

const stats: DashboardStats = {
  revenue: 12_500_000,
  total_orders: 3,
  top_products: [{ product_id: 'road', product_name: 'Aero R2', quantity_sold: 4 }],
  low_stock_variants: [
    { sku: 'AERO-R2-M', product_name: 'Aero R2', variant_label: 'M / Đen', stock: 0 },
  ],
  orders_by_status: {
    pending_payment: 1,
    paid: 1,
    processing: 0,
    shipping: 0,
    delivered: 1,
    cancelled: 0,
    refunding: 0,
    refunded: 0,
  },
}

const empty: DashboardStats = {
  revenue: 0,
  total_orders: 0,
  top_products: [],
  low_stock_variants: [],
  orders_by_status: {
    pending_payment: 0,
    paid: 0,
    processing: 0,
    shipping: 0,
    delivered: 0,
    cancelled: 0,
    refunding: 0,
    refunded: 0,
  },
}

function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DashboardStatsView title="Tổng quan">
        <a href="/admin/products">Quản lý sản phẩm</a>
      </DashboardStatsView>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

test('announces loading and then renders the metrics and order counts', async () => {
  let resolveStats!: (value: DashboardStats) => void
  vi.mocked(getMockDashboardStats).mockReturnValue(
    new Promise<DashboardStats>((resolve) => {
      resolveStats = resolve
    }),
  )
  renderDashboard()

  expect(screen.getByRole('status')).toHaveTextContent('Đang tải thống kê…')
  expect(screen.getByRole('link', { name: 'Quản lý sản phẩm' })).toBeInTheDocument()

  resolveStats(stats)
  expect(await screen.findByText('12.500.000đ')).toBeInTheDocument()
  expect(screen.getByText('Dữ liệu demo')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Đơn hàng theo trạng thái' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Sản phẩm bán chạy' })).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Cảnh báo tồn kho' })).toBeInTheDocument()
})

test('shows the empty message and zero-valued statistics for an empty range', async () => {
  vi.mocked(getMockDashboardStats).mockResolvedValue(empty)
  renderDashboard()

  expect(
    await screen.findByText('Không có đơn hàng trong khoảng thời gian đã chọn.'),
  ).toBeInTheDocument()
  expect(screen.getByText('0đ')).toBeInTheDocument()
  expect(screen.getByText('Chưa có sản phẩm bán trong khoảng thời gian này.')).toBeInTheDocument()
  expect(screen.getByText('Không có SKU cần bổ sung tồn kho.')).toBeInTheDocument()
  const table = screen.getByRole('table')
  expect(within(table).getAllByRole('cell', { name: '0' })).toHaveLength(8)
})

test('allows retry after a statistics request fails', async () => {
  const user = userEvent.setup()
  vi.mocked(getMockDashboardStats)
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce(stats)
  renderDashboard()

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Không thể tải thống kê. Vui lòng thử lại.',
  )
  expect(screen.getByRole('link', { name: 'Quản lý sản phẩm' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(await screen.findByText('12.500.000đ')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(getMockDashboardStats).toHaveBeenCalledTimes(2)
})

test('keeps the current data until a valid changed range is applied', async () => {
  const user = userEvent.setup()
  const changedStats: DashboardStats = {
    revenue: 23_000_000,
    total_orders: 4,
    top_products: [{ product_id: 'mtb', product_name: 'Trail M1', quantity_sold: 7 }],
    low_stock_variants: stats.low_stock_variants,
    orders_by_status: { ...stats.orders_by_status, delivered: 2 },
  }
  vi.mocked(getMockDashboardStats).mockResolvedValueOnce(stats).mockResolvedValueOnce(changedStats)
  renderDashboard()
  expect(await screen.findByText('12.500.000đ')).toBeInTheDocument()

  fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2020-01-01' } })
  fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2019-12-31' } })
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.',
  )
  expect(screen.getByText('12.500.000đ')).toBeInTheDocument()
  expect(getMockDashboardStats).toHaveBeenCalledTimes(1)

  fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2020-01-07' } })
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByText('23.000.000đ')).toBeInTheDocument()
  expect(getMockDashboardStats).toHaveBeenLastCalledWith({ from: '2020-01-01', to: '2020-01-07' })
  const delivered = screen.getByRole('row', { name: /Đã giao/ })
  expect(within(delivered).getByRole('cell', { name: '2' })).toBeInTheDocument()
  expect(
    within(screen.getByRole('region', { name: 'Sản phẩm bán chạy' })).getByText('Trail M1'),
  ).toBeInTheDocument()
  expect(
    within(screen.getByRole('region', { name: 'Cảnh báo tồn kho' })).getByText('AERO-R2-M'),
  ).toBeInTheDocument()
})

test('loads real API statistics in production without showing demo data', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: {
      revenue: 38_500_000,
      total_orders: 3,
      orders_by_status: {
        pending_payment: 1,
        paid: 1,
        processing: 0,
        shipping: 0,
        delivered: 0,
        cancelled: 0,
        refunding: 1,
        refunded: 0,
      },
      top_products: [{ product_id: 31, product_name: 'Xe đạp road API', quantity_sold: 2 }],
      low_stock_variants: [
        { sku: 'API-SKU-1', product_name: 'Xe đạp road API', variant_label: 'M / Đen', stock: 2 },
      ],
    },
  })
  renderDashboard()

  expect(await screen.findByText('38.500.000đ')).toBeInTheDocument()
  expect(screen.queryByText('Dữ liệu demo')).not.toBeInTheDocument()
  expect(
    within(screen.getByRole('region', { name: 'Sản phẩm bán chạy' })).getByText('Xe đạp road API'),
  ).toBeInTheDocument()
  expect(
    within(screen.getByRole('region', { name: 'Cảnh báo tồn kho' })).getByText('API-SKU-1'),
  ).toBeInTheDocument()
  expect(screen.getByRole('rowheader', { name: 'Đang hoàn tiền' })).toBeInTheDocument()
  expect(getMockDashboardStats).not.toHaveBeenCalled()
})
