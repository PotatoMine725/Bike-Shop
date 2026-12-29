import { messages } from '@/lib/messages'
import { businessOrderDate } from './dates'
import { changeOrderStatus, refundOrder, completeRefund } from './orderWorkflow'
import type {
  AdminOrder,
  AdminOrderHistory,
  AdminOrderQuery,
  AdminOrderResult,
  AdminOrderSummary,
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
    status: 'paid',
    name: 'Xe đạp địa hình Trail M1',
    price: 7690000,
    qty: 1,
  },
  {
    daysAgo: 10,
    status: 'pending_payment',
    name: 'Bình nước thể thao 650 ml',
    price: 140000,
    qty: 2,
  },
  { daysAgo: 18, status: 'refunding', name: 'Xe đạp Gravel G1', price: 15900000, qty: 1 },
  { daysAgo: 29, status: 'refunded', name: 'Xe đạp thành phố C3', price: 4290000, qty: 1 },
] as const satisfies readonly {
  daysAgo: number
  status: AdminOrderStatus
  name: string
  price: number
  qty: number
}[]

function historyPath(status: AdminOrderStatus): AdminOrderStatus[] {
  if (status === 'cancelled') return ['pending_payment', 'cancelled']
  if (status === 'refunding' || status === 'refunded') {
    const history: AdminOrderStatus[] = ['pending_payment', 'paid', 'processing', 'refunding']
    if (status === 'refunded') history.push('refunded')
    return history
  }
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
    const payment: OrderPaymentState =
      row.status === 'refunded'
        ? 'refunded'
        : row.status === 'pending_payment' || row.status === 'cancelled'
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
    const path = historyPath(row.status)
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
      id: index + 1,
      code: `BK2612-${sequence.padStart(4, '0')}`,
      created_at: createdAt.toISOString(),
      status: row.status,
      payment: { status: payment },
      contact_email: `customer${sequence}@example.test`,
      user: {
        id: index + 1,
        username: `customer${sequence}`,
        email: `customer${sequence}@example.test`,
      },
      shipping_address: {
        ward: 'Phường mẫu',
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

let demoOrders = makeDemoOrders()

export function resetDemoOrders() {
  demoOrders = makeDemoOrders()
}

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
}

export function summarizeOrder(order: AdminOrder): AdminOrderSummary {
  const { id, code, created_at, status, total, contact_email } = order
  return {
    id,
    code,
    created_at,
    status,
    total,
    contact_email,
    payment_status: order.payment.status,
    recipient: order.shipping_address.recipient,
  }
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
        [order.code, order.shipping_address.recipient, order.contact_email ?? ''].some((value) =>
          normalizeSearch(value).includes(search),
        ) &&
        (query.status === 'all' || order.status === query.status) &&
        (!query.date_from || date >= query.date_from) &&
        (!query.date_to || date <= query.date_to)
      )
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id - b.id)
  const start = (query.page - 1) * query.page_size
  return {
    items: matches.slice(start, start + query.page_size).map(summarizeOrder),
    total: matches.length,
    page: query.page,
    page_size: query.page_size,
  }
}

export function getMockAdminOrders(query: AdminOrderQuery): Promise<AdminOrderResult> {
  return Promise.resolve(filterAdminOrders(demoOrders, query))
}
export function getMockAdminOrder(id: number): Promise<AdminOrder | null> {
  return Promise.resolve(demoOrders.find((order) => order.id === id) ?? null)
}

function updateOrder(id: number, change: (order: AdminOrder) => AdminOrder): AdminOrder {
  const index = demoOrders.findIndex((order) => order.id === id)
  if (index < 0) throw new Error('Order not found')
  const updated = change(demoOrders[index])
  demoOrders[index] = updated
  return updated
}

export async function changeMockOrderStatus(
  id: number,
  status: AdminOrderStatus,
): Promise<AdminOrder> {
  return updateOrder(id, (order) => changeOrderStatus(order, status))
}
export async function refundMockOrder(id: number): Promise<AdminOrder> {
  updateOrder(id, (order) => refundOrder(order))
  return updateOrder(id, (order) => completeRefund(order))
}
