import { Link } from 'react-router-dom'
import { messages } from '@/lib/messages'
import { formatOrderDateTime } from './dates'
import { formatOrderMoney } from './format'
import { OrderPaymentLabel, OrderStatusBadge } from './OrderStatusBadge'
import type { AdminOrderSummary } from './types'

export function OrderListTable({ orders }: { orders: readonly AdminOrderSummary[] }) {
  const m = messages.adminOrderManagement
  return (
    <div
      role="region"
      aria-label={m.table}
      tabIndex={0}
      className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
    >
      <table className="w-full min-w-[900px] text-sm">
        <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-xs text-[color:var(--admin-color-muted)]">
          <tr>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.code}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.created}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.customer}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-semibold whitespace-nowrap">
              {m.total}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.status}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.payment}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.actions}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[color:var(--admin-color-border)]">
          {orders.map((order) => (
            <tr key={order.id} className="hover:bg-[var(--admin-color-background)]">
              <th scope="row" className="px-4 py-3 text-left font-semibold whitespace-nowrap">
                {order.code}
              </th>
              <td className="px-4 py-3 whitespace-nowrap text-[color:var(--admin-color-muted)] tabular-nums">
                {formatOrderDateTime(order.created_at)}
              </td>
              <td className="max-w-52 px-4 py-3 break-words">
                <p className="font-medium">{order.recipient}</p>
                <p className="mt-0.5 text-xs text-[color:var(--admin-color-muted)]">
                  {order.contact_email}
                </p>
              </td>
              <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">
                {formatOrderMoney(order.total)}
              </td>
              <td className="px-4 py-3">
                <OrderStatusBadge status={order.status} />
              </td>
              <td className="px-4 py-3">
                <OrderPaymentLabel state={order.payment_status} />
              </td>
              <td className="px-4 py-3">
                <Link
                  to={`/admin/orders/${order.id}`}
                  aria-label={m.viewLabel(order.code)}
                  className="inline-flex min-h-9 items-center text-sm font-semibold whitespace-nowrap text-[color:var(--admin-color-accent)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
                >
                  {m.view}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
