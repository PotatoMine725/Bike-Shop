import { getDefaultDateRange } from './dates'
import { aggregateDashboardStats, getMockDashboardStats } from './mock'
import type { DashboardOrder } from './types'

const orders: DashboardOrder[] = [
  {
    placed_on: '2026-12-12',
    status: 'paid',
    total: 99_000_000,
    items: [{ product_id: 'outside-before', product_name: 'Ngoài khoảng trước', quantity: 9 }],
  },
  {
    placed_on: '2026-12-13',
    status: 'pending_payment',
    total: 2_000_000,
    items: [{ product_id: 'unpaid', product_name: 'Chưa thanh toán', quantity: 9 }],
  },
  {
    placed_on: '2026-12-14',
    status: 'paid',
    total: 5_000_000,
    items: [{ product_id: 'road', product_name: 'Aero R2', quantity: 2 }],
  },
  {
    placed_on: '2026-12-15',
    status: 'processing',
    total: 6_000_000,
    items: [{ product_id: 'road', product_name: 'Aero R2', quantity: 1 }],
  },
  {
    placed_on: '2026-12-16',
    status: 'shipping',
    total: 7_000_000,
    items: [{ product_id: 'mtb', product_name: 'Trail M1', quantity: 2 }],
  },
  {
    placed_on: '2026-12-17',
    status: 'delivered',
    total: 8_000_000,
    items: [{ product_id: 'helmet', product_name: 'Mũ bảo hiểm Urban', quantity: 1 }],
  },
  {
    placed_on: '2026-12-18',
    status: 'cancelled',
    total: 3_000_000,
    items: [{ product_id: 'cancelled', product_name: 'Đã hủy', quantity: 10 }],
  },
  {
    placed_on: '2026-12-19',
    status: 'refunded',
    total: 4_000_000,
    items: [{ product_id: 'refunded', product_name: 'Hoàn tiền', quantity: 10 }],
  },
  {
    placed_on: '2026-12-20',
    status: 'paid',
    total: 90_000_000,
    items: [{ product_id: 'outside-after', product_name: 'Ngoài khoảng sau', quantity: 9 }],
  },
]

test('aggregates an inclusive range and excludes unpaid, cancelled, and refunded revenue', () => {
  expect(
    aggregateDashboardStats(
      orders,
      { from: '2026-12-13', to: '2026-12-19' },
      [
        { sku: 'SKU-OK', product_name: 'Đủ hàng', variant_label: 'M', stock: 10 },
        { sku: 'SKU-LOW', product_name: 'Sắp hết', variant_label: 'L', stock: 2 },
        { sku: 'SKU-OUT', product_name: 'Hết hàng', variant_label: 'S', stock: 0 },
      ],
    ),
  ).toEqual({
    revenue: 26_000_000,
    total_orders: 7,
    top_products: [
      { product_id: 'road', product_name: 'Aero R2', quantity_sold: 3 },
      { product_id: 'mtb', product_name: 'Trail M1', quantity_sold: 2 },
      { product_id: 'helmet', product_name: 'Mũ bảo hiểm Urban', quantity_sold: 1 },
    ],
    low_stock_variants: [
      { sku: 'SKU-OUT', product_name: 'Hết hàng', variant_label: 'S', stock: 0 },
      { sku: 'SKU-LOW', product_name: 'Sắp hết', variant_label: 'L', stock: 2 },
    ],
    orders_by_status: {
      pending_payment: 1,
      paid: 1,
      processing: 1,
      shipping: 1,
      delivered: 1,
      cancelled: 1,
      refunding: 0,
      refunded: 1,
    },
  })
})

test('includes a single-day range and preserves zero counts for every other status', () => {
  expect(aggregateDashboardStats(orders, { from: '2026-12-15', to: '2026-12-15' })).toEqual({
    revenue: 6_000_000,
    total_orders: 1,
    top_products: [{ product_id: 'road', product_name: 'Aero R2', quantity_sold: 1 }],
    low_stock_variants: [],
    orders_by_status: {
      pending_payment: 0,
      paid: 0,
      processing: 1,
      shipping: 0,
      delivered: 0,
      cancelled: 0,
      refunding: 0,
      refunded: 0,
    },
  })
})

test('returns zero totals and every status for an empty range', () => {
  expect(aggregateDashboardStats(orders, { from: '2026-01-01', to: '2026-01-01' })).toEqual({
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
  })
})

test('returns deterministic demo statistics that vary with the selected date range', async () => {
  const now = new Date('2026-12-19T06:00:00Z')
  const defaultRange = getDefaultDateRange(now)
  const week = await getMockDashboardStats(defaultRange, now)
  const month = await getMockDashboardStats({ from: '2026-11-20', to: defaultRange.to }, now)
  const emptyRange = await getMockDashboardStats({ from: '2020-01-01', to: '2020-01-07' }, now)

  expect(week).toEqual(await getMockDashboardStats(defaultRange, now))
  expect(week.total_orders).toBeGreaterThan(0)
  expect(week.revenue).toBeGreaterThan(0)
  expect(week.top_products.length).toBeGreaterThan(0)
  expect(week.top_products.length).toBeLessThanOrEqual(5)
  expect(week.low_stock_variants.length).toBeGreaterThan(0)
  expect(Object.values(week.orders_by_status).reduce((sum, count) => sum + count, 0)).toBe(
    week.total_orders,
  )
  expect(month.total_orders).toBeGreaterThan(week.total_orders)
  expect(month.revenue).toBeGreaterThan(week.revenue)
  expect(month.top_products).not.toEqual(week.top_products)
  expect(month.low_stock_variants).toEqual(week.low_stock_variants)
  expect(emptyRange.top_products).toEqual([])
  expect(emptyRange.low_stock_variants).toEqual(week.low_stock_variants)
})
