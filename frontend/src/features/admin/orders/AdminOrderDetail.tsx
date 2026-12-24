import { Link, useParams } from 'react-router-dom'
import { messages } from '@/lib/messages'
import { formatOrderDateTime } from './dates'
import { OrderActions } from './OrderActions'
import { OrderCustomer, OrderHistory, OrderItems, OrderPayment, OrderSummary } from './OrderDetails'
import { OrderStatusBadge } from './OrderStatusBadge'
import { useAdminOrder, useAdminOrderActions } from './useAdminOrders'

const notice =
  'rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-4 py-5 text-sm text-[color:var(--admin-color-muted)]'

export function AdminOrderDetail() {
  const m = messages.adminOrderManagement
  const { id } = useParams<{ id: string }>()
  const query = useAdminOrder(Number(id))
  const actions = useAdminOrderActions()
  const isDemo = query.source === 'demo'
  const order = isDemo ? query.data : undefined
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {order ? m.detailTitle(order.code) : m.detail}
          </h1>
          {order && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <OrderStatusBadge status={order.status} />
              <time
                dateTime={order.created_at}
                className="text-sm text-[color:var(--admin-color-muted)] tabular-nums"
              >
                {formatOrderDateTime(order.created_at)}
              </time>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isDemo && (
            <span className="rounded-sm border border-[color:var(--admin-color-border)] px-2.5 py-1 text-xs font-medium text-[color:var(--admin-color-muted)]">
              {m.demo}
            </span>
          )}
          <Link
            to="/admin/orders"
            className="inline-flex min-h-10 items-center rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-semibold text-[color:var(--admin-color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
          >
            {m.backToList}
          </Link>
        </div>
      </div>
      <div className="mt-5 min-w-0 space-y-4">
        {!isDemo ? (
          <p role="status" className={notice}>
            {m.detailUnavailable}
          </p>
        ) : query.isPending ? (
          <p role="status" className={notice}>
            {m.loading}
          </p>
        ) : !order && !query.isError ? (
          <p role="status" className={notice}>
            {m.notFound}
          </p>
        ) : null}
        {isDemo && query.isError && (
          <div className={notice}>
            <p role="alert" className="text-red-700">
              {order ? m.detailRefreshError : m.detailError}
            </p>
            <button
              type="button"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
              className="mt-2 font-semibold text-[color:var(--admin-color-accent)]"
            >
              {m.retry}
            </button>
          </div>
        )}
        {order && (
          <>
            {!query.isError && (
              <OrderActions
                key={order.id}
                order={order}
                onChangeStatus={async (status) => {
                  await actions.mutateAsync({ kind: 'status', id: order.id, status })
                }}
                onRefund={async () => {
                  const result = await actions.mutateAsync({ kind: 'refund', id: order.id })
                  return result.status
                }}
              />
            )}
            <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-4">
                <OrderItems order={order} />
                <OrderSummary order={order} />
                <OrderHistory order={order} />
              </div>
              <div className="min-w-0 space-y-4">
                <OrderCustomer order={order} />
                <OrderPayment order={order} />
              </div>
            </div>
          </>
        )}
      </div>
    </>
  )
}
