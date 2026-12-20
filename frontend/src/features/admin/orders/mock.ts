import { messages } from '@/lib/messages'
import { businessOrderDate } from './dates'
import { changeOrderStatus, refundOrder } from './orderWorkflow'
import type {
  AdminOrder,
  AdminOrderHistory,
  AdminOrderQuery,
  AdminOrderResult,
  AdminOrderStatus,
  OrderPaymentState,
} from './types'

const fixtureRows = [
  {
    daysAgo: 0,
    status: 'pending_payment',
    name: 'Xe đạp địa hình Trail M1',
    price: 7690000,
    qty: 1,
  },
  { daysAgo: 0, status: 'paid', name: 'Xe đạp đường trường Aero R2', price: 12500000, qty: 1 },
  { daysAgo: 1, status: 'processing', name: 'Mũ bảo hiểm Urban', price: 450000, qty: 3 },
  { daysAgo: 1, status: 'shipping', name: 'Xe đạp thành phố C3', price: 4290000, qty: 1 },
  { daysAgo: 2, status: 'delivered', name: 'Xe đạp Gravel G1', price: 15900000, qty: 1 },
  { daysAgo: 2, status: 'cancelled', name: 'Đèn xe đạp LED', price: 225000, qty: 2 },
  { daysAgo: 3, status: 'refunded', name: 'Bộ phanh đĩa B1', price: 890000, qty: 1 },
  { daysAgo: 3, status: 'paid', name: 'Xe đạp đường trường Aero R1', price: 9900000, qty: 1 },
  { daysAgo: 4, status: 'processing', name: 'Lốp xe đường trường 700x28', price: 690000, qty: 2 },
  { daysAgo: 5, status: 'shipping', name: 'Xe đạp địa hình Trail M2', price: 11200000, qty: 1 },
  { daysAgo: 6, status: 'delivered', name: 'Khóa xe đạp chữ U', price: 360000, qty: 2 },
  {
    daysAgo: 8,
    status: 'cancelled',
    name: 'Xe đạp địa hình Trail M1',
    price: 7690000,
    qty: 1,
    captured: true,
  },
  {
    daysAgo: 10,
    status: 'pending_payment',
    name: 'Bình nước thể thao 650 ml',
    price: 140000,
    qty: 2,
  },
  { daysAgo: 18, status: 'delivered', name: 'Xe đạp Gravel G1', price: 15900000, qty: 1 },
  { daysAgo: 29, status: 'refunded', name: 'Xe đạp thành phố C3', price: 4290000, qty: 1 },
] as const satisfies readonly {
  daysAgo: number
  status: AdminOrderStatus
  name: string
  price: number
  qty: number
  captured?: boolean
}[]

function historyPath(status: AdminOrderStatus, captured: boolean): AdminOrderStatus[] {
  if (status === 'cancelled')
    return captured ? ['pending_payment', 'paid', 'cancelled'] : ['pending_payment', 'cancelled']
  if (status === 'refunded') return ['pending_payment', 'paid', 'processing', 'refunded']
  const path: AdminOrderStatus[] = [
    'pending_payment',
    'paid',
    'processing',
    'shipping',
    'delivered',
  ]
  return path.slice(0, path.indexOf(status) + 1)
}

function makeDemoOrders(now = new Date()): AdminOrder[] {
  return fixtureRows.map((row, index) => {
    const sequence = String(index + 1).padStart(2, '0')
    const createdAt = new Date(now.getTime() - row.daysAgo * 86400000 - (index + 2) * 3600000)
    const captured = row.status === 'cancelled' && 'captured' in row && row.captured
    const payment: OrderPaymentState =
      row.status === 'refunded'
        ? 'refunded'
        : row.status === 'pending_payment' || (row.status === 'cancelled' && !captured)
          ? 'unpaid'
          : 'paid'
    const items = [
      {
        id: `item-${sequence}`,
        product_name: row.name,
        variant_label: row.name.startsWith('Xe đạp') ? 'M / Đen' : 'Tiêu chuẩn',
        unit_price: row.price,
        quantity: row.qty,
      },
    ]
    if (index % 3 === 1)
      items.push({
        id: `extra-${sequence}`,
        product_name: 'Bình nước thể thao 650 ml',
        variant_label: '650 ml',
        unit_price: 140000,
        quantity: 1,
      })
    const subtotal = items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0)
    const discount = index % 4 === 0 ? 50000 : 0
    const shippingFee = subtotal >= 5000000 ? 0 : 30000
    const total = subtotal - discount + shippingFee
    const path = historyPath(row.status, captured)
    const history: AdminOrderHistory[] = path.map((status, step) => ({
      from_status: step === 0 ? null : path[step - 1],
      to_status: status,
      changed_by:
        step <= 1
          ? messages.adminOrderManagement.systemActor
          : messages.adminOrderManagement.adminActor,
      created_at: new Date(createdAt.getTime() + step * 300000).toISOString(),
    }))
    return {
      id: `order-${sequence}`,
      code: `BK2612-${sequence.padStart(4, '0')}`,
      created_at: createdAt.toISOString(),
      status: row.status,
      payment_state: payment,
      payment_method: 'stripe',
      refund_amount: payment === 'refunded' ? total : 0,
      customer: { name: `Khách mẫu ${sequence}`, email: `customer${sequence}@example.test` },
      shipping_address: {
        recipient: `Khách mẫu ${sequence}`,
        phone: '0000000000',
        line: `Địa chỉ demo ${sequence}`,
        district: 'Quận mẫu',
        province: 'TP. Hồ Chí Minh',
      },
      items,
      subtotal,
      discount,
      shipping_fee: shippingFee,
      total,
      note: '',
      history,
    }
  })
}

const demoOrders = makeDemoOrders()

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
}

export function filterAdminOrders(
  orders: readonly AdminOrder[],
  query: AdminOrderQuery,
): AdminOrderResult {
  const search = normalizeSearch(query.q)
  const matches = orders
    .filter((order) => {
      const date = businessOrderDate(order.created_at)
      return (
        [order.code, order.customer.name, order.customer.email].some((value) =>
          normalizeSearch(value).includes(search),
        ) &&
        (query.status === 'all' || order.status === query.status) &&
        (!query.from || date >= query.from) &&
        (!query.to || date <= query.to)
      )
    })
    .sort(
      (a, b) =>
        Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id, 'en'),
    )
  const start = (query.page - 1) * query.size
  return {
    items: matches.slice(start, start + query.size),
    total: matches.length,
    page: query.page,
    size: query.size,
  }
}

export function getMockAdminOrders(query: AdminOrderQuery): Promise<AdminOrderResult> {
  return Promise.resolve(filterAdminOrders(demoOrders, query))
}
export function getMockAdminOrder(id: string): Promise<AdminOrder | null> {
  return Promise.resolve(demoOrders.find((order) => order.id === id) ?? null)
}

function updateOrder(id: string, change: (order: AdminOrder) => AdminOrder): AdminOrder {
  const index = demoOrders.findIndex((order) => order.id === id)
  if (index < 0) throw new Error('Order not found')
  const updated = change(demoOrders[index])
  demoOrders[index] = updated
  return updated
}

export async function changeMockOrderStatus(
  id: string,
  status: AdminOrderStatus,
): Promise<AdminOrder> {
  return updateOrder(id, (order) => changeOrderStatus(order, status))
}
export async function refundMockOrder(id: string): Promise<AdminOrder> {
  return updateOrder(id, (order) => refundOrder(order))
}
