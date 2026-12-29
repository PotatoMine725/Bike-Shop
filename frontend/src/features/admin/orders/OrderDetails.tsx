import { useId } from 'react'
import { messages } from '@/lib/messages'
import { formatOrderDateTime } from './dates'
import { formatOrderMoney, orderNumberFormat } from './format'
import { OrderPaymentLabel } from './OrderStatusBadge'
import type { AdminOrder } from './types'

const panelClass =
  'min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]'
const headingClass =
  'border-b border-[color:var(--admin-color-border)] px-4 py-3 text-sm font-semibold sm:px-5'

export function OrderItems({ order }: { order: AdminOrder }) {
  const titleId = useId(),
    m = messages.adminOrderManagement
  return (
    <section aria-labelledby={titleId} className={panelClass}>
      <h2 id={titleId} className={headingClass}>
        {m.products}
      </h2>
      <div
        role="region"
        aria-label={m.itemsTable}
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
      >
        <table className="w-full min-w-[480px] text-sm">
          <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-xs text-[color:var(--admin-color-muted)]">
            <tr>
              <th scope="col" className="px-4 py-3 text-left font-medium">
                {m.product}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                {m.unitPrice}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                {m.quantity}
              </th>
              <th scope="col" className="px-4 py-3 text-right font-medium">
                {m.lineTotal}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[color:var(--admin-color-border)]">
            {order.items.map((item) => (
              <tr key={item.id}>
                <th scope="row" className="px-4 py-3 text-left font-medium">
                  <p>{item.product_name}</p>
                  {item.variant_label && (
                    <p className="mt-0.5 text-xs font-normal text-[color:var(--admin-color-muted)]">
                      {item.variant_label}
                    </p>
                  )}
                </th>
                <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                  {formatOrderMoney(item.unit_price)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {orderNumberFormat.format(item.quantity)}
                </td>
                <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">
                  {formatOrderMoney(item.unit_price * item.quantity)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function OrderSummary({ order }: { order: AdminOrder }) {
  const titleId = useId(),
    m = messages.adminOrderManagement
  return (
    <section aria-labelledby={titleId} className={panelClass}>
      <h2 id={titleId} className={headingClass}>
        {m.summary}
      </h2>
      <dl className="divide-y divide-[color:var(--admin-color-border)] px-4 text-sm sm:px-5">
        <div className="flex justify-between gap-3 py-3">
          <dt>{m.subtotal}</dt>
          <dd className="tabular-nums">{formatOrderMoney(order.subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-3 py-3">
          <dt>{m.discount}</dt>
          <dd className="tabular-nums">
            {order.discount > 0 ? '-' : ''}
            {formatOrderMoney(order.discount)}
          </dd>
        </div>
        <div className="flex justify-between gap-3 py-3">
          <dt>{m.shippingFee}</dt>
          <dd className="tabular-nums">{formatOrderMoney(order.shipping_fee)}</dd>
        </div>
        <div className="flex justify-between gap-3 py-4 text-base font-semibold">
          <dt>{m.total}</dt>
          <dd className="tabular-nums">{formatOrderMoney(order.total)}</dd>
        </div>
        {order.status === 'refunded' && (
          <div className="flex justify-between gap-3 py-3 text-[color:var(--admin-color-muted)]">
            <dt>{m.refundedAmount}</dt>
            <dd className="tabular-nums">{formatOrderMoney(order.total)}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}

export function OrderCustomer({ order }: { order: AdminOrder }) {
  const titleId = useId(),
    m = messages.adminOrderManagement
  return (
    <section aria-labelledby={titleId} className={panelClass}>
      <h2 id={titleId} className={headingClass}>
        {m.shippingAddress}
      </h2>
      <div className="space-y-3 px-4 py-4 text-sm break-words sm:px-5">
        <div>
          <p className="text-xs text-[color:var(--admin-color-muted)]">{m.customer}</p>
          <p className="font-medium">{order.user?.username ?? order.shipping_address.recipient}</p>
          {order.contact_email && <p>{order.contact_email}</p>}
        </div>
        <div>
          <p className="text-xs text-[color:var(--admin-color-muted)]">{m.recipient}</p>
          <p className="font-medium">{order.shipping_address.recipient}</p>
          <p>{order.shipping_address.phone}</p>
        </div>
        <div>
          <p className="text-xs text-[color:var(--admin-color-muted)]">{m.address}</p>
          <p>{order.shipping_address.line}</p>
          <p>
            {[
              order.shipping_address.ward,
              order.shipping_address.district,
              order.shipping_address.province,
            ]
              .filter(Boolean)
              .join(', ')}
          </p>
        </div>
        {order.note && (
          <div>
            <p className="text-xs text-[color:var(--admin-color-muted)]">{m.note}</p>
            <p>{order.note}</p>
          </div>
        )}
      </div>
    </section>
  )
}

export function OrderPayment({ order }: { order: AdminOrder }) {
  const titleId = useId(),
    m = messages.adminOrderManagement
  return (
    <section aria-labelledby={titleId} className={panelClass}>
      <h2 id={titleId} className={headingClass}>
        {m.paymentInfo}
      </h2>
      <dl className="space-y-3 px-4 py-4 text-sm sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt>{m.payment}</dt>
          <dd>
            <OrderPaymentLabel state={order.payment.status} />
          </dd>
        </div>
        {order.payment.review_reason && (
          <div className="rounded-sm border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <dt className="font-semibold">{m.reviewReason}</dt>
            <dd className="mt-1">{order.payment.review_reason}</dd>
          </div>
        )}
      </dl>
    </section>
  )
}

export function OrderHistory({ order }: { order: AdminOrder }) {
  const titleId = useId(),
    m = messages.adminOrderManagement
  const history = [...order.history].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
  )
  return (
    <section aria-labelledby={titleId} className={panelClass}>
      <h2 id={titleId} className={headingClass}>
        {m.history}
      </h2>
      <ol className="space-y-4 px-4 py-4 sm:px-5">
        {history.map((entry, index) => (
          <li
            key={`${entry.created_at}-${index}`}
            className="relative border-l border-[color:var(--admin-color-border)] pl-4"
          >
            <span
              aria-hidden="true"
              className="absolute -left-1 top-1.5 h-2 w-2 rounded-full bg-[var(--admin-color-brand)]"
            />
            <p className="text-sm font-medium">
              {entry.from_status
                ? `${m.statusLabels[entry.from_status]} → ${m.statusLabels[entry.to_status]}`
                : `${m.createdEvent} · ${m.statusLabels[entry.to_status]}`}
            </p>
            <time
              dateTime={entry.created_at}
              className="mt-1 block text-xs text-[color:var(--admin-color-muted)]"
            >
              {formatOrderDateTime(entry.created_at)}
            </time>
            <p className="text-xs text-[color:var(--admin-color-muted)]">
              {entry.changed_by ?? m.systemActor}
            </p>
          </li>
        ))}
      </ol>
    </section>
  )
}
