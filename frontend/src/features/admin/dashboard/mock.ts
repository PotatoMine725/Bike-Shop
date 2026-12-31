import { getBusinessDate, shiftDate } from './dates'
import {
  aggregateTopProducts,
  selectLowStockVariants,
  type LowStockVariant,
  type ProductSaleLine,
} from './productStats'
import type { DashboardOrder, DashboardStats, DateRange, OrderStatus } from './types'

const REVENUE_STATUSES = new Set<OrderStatus>(['paid', 'processing', 'shipping', 'delivered'])

const demoProductNames = {
  road: 'Xe đạp đường trường Aero R2',
  mtb: 'Xe đạp địa hình Trail M1',
  helmet: 'Mũ bảo hiểm Urban',
  lamp: 'Đèn xe đạp LED',
  lock: 'Khóa xe đạp chữ U',
  city: 'Xe đạp thành phố C3',
  gravel: 'Xe đạp Gravel G1',
} as const

const demoOrders = [
  { daysAgo: 0, status: 'paid', total: 8_490_000, product: 'mtb', quantity: 1 },
  { daysAgo: 0, status: 'pending_payment', total: 690_000, product: 'helmet', quantity: 1 },
  { daysAgo: 1, status: 'processing', total: 12_500_000, product: 'road', quantity: 1 },
  { daysAgo: 1, status: 'delivered', total: 1_350_000, product: 'helmet', quantity: 3 },
  { daysAgo: 2, status: 'shipping', total: 6_790_000, product: 'city', quantity: 1 },
  { daysAgo: 2, status: 'paid', total: 450_000, product: 'lamp', quantity: 2 },
  { daysAgo: 3, status: 'delivered', total: 15_900_000, product: 'gravel', quantity: 1 },
  { daysAgo: 3, status: 'cancelled', total: 2_250_000, product: 'helmet', quantity: 5 },
  { daysAgo: 4, status: 'processing', total: 4_290_000, product: 'city', quantity: 1 },
  { daysAgo: 4, status: 'delivered', total: 720_000, product: 'lock', quantity: 2 },
  { daysAgo: 5, status: 'shipping', total: 9_900_000, product: 'road', quantity: 1 },
  { daysAgo: 5, status: 'refunded', total: 1_150_000, product: 'lamp', quantity: 3 },
  { daysAgo: 6, status: 'delivered', total: 7_690_000, product: 'mtb', quantity: 1 },
  { daysAgo: 6, status: 'pending_payment', total: 380_000, product: 'lock', quantity: 1 },
  { daysAgo: 8, status: 'delivered', total: 19_500_000, product: 'gravel', quantity: 1 },
  { daysAgo: 10, status: 'delivered', total: 8_950_000, product: 'mtb', quantity: 1 },
  { daysAgo: 12, status: 'delivered', total: 1_290_000, product: 'helmet', quantity: 3 },
  { daysAgo: 15, status: 'refunded', total: 5_990_000, product: 'city', quantity: 1 },
  { daysAgo: 18, status: 'delivered', total: 11_200_000, product: 'road', quantity: 1 },
  { daysAgo: 22, status: 'cancelled', total: 890_000, product: 'lamp', quantity: 4 },
  { daysAgo: 25, status: 'delivered', total: 4_590_000, product: 'city', quantity: 1 },
  { daysAgo: 29, status: 'delivered', total: 6_290_000, product: 'mtb', quantity: 1 },
] as const satisfies readonly {
  daysAgo: number
  status: OrderStatus
  total: number
  product: keyof typeof demoProductNames
  quantity: number
}[]

const demoStock: readonly LowStockVariant[] = [
  { sku: 'AERO-R2-M', product_name: demoProductNames.road, variant_label: 'M / Đen', stock: 0 },
  { sku: 'TRAIL-M1-L', product_name: demoProductNames.mtb, variant_label: 'L / Đỏ', stock: 2 },
  {
    sku: 'HELMET-U-M',
    product_name: demoProductNames.helmet,
    variant_label: 'M / Trắng',
    stock: 4,
  },
  { sku: 'LED-USB', product_name: demoProductNames.lamp, variant_label: 'Đen', stock: 5 },
  { sku: 'LOCK-U', product_name: demoProductNames.lock, variant_label: 'Đen', stock: 12 },
]

export function aggregateDashboardStats(
  orders: readonly DashboardOrder[],
  range: DateRange,
  stock: readonly LowStockVariant[] = [],
): DashboardStats {
  const stats: DashboardStats = {
    revenue: 0,
    total_orders: 0,
    top_products: [],
    low_stock_variants: selectLowStockVariants(stock),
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

  const saleLines: ProductSaleLine[] = []

  for (const order of orders) {
    if (order.placed_on < range.from || order.placed_on > range.to) continue

    stats.total_orders += 1
    stats.orders_by_status[order.status] += 1
    if (REVENUE_STATUSES.has(order.status)) {
      stats.revenue += order.total
      saleLines.push(...order.items)
    }
  }

  stats.top_products = aggregateTopProducts(saleLines)
  return stats
}

export function getMockDashboardStats(range: DateRange, now = new Date()): Promise<DashboardStats> {
  const today = getBusinessDate(now)
  const orders = demoOrders.map((order) => ({
    placed_on: shiftDate(today, -order.daysAgo),
    status: order.status,
    total: order.total,
    items: [
      {
        product_id: order.product,
        product_name: demoProductNames[order.product],
        quantity: order.quantity,
      },
    ],
  }))

  return Promise.resolve(aggregateDashboardStats(orders, range, demoStock))
}
