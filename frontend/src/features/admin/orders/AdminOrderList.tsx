import { useState } from 'react'
import { messages } from '@/lib/messages'
import { validOrderDateRange } from './dates'
import { orderNumberFormat } from './format'
import { OrderListFilters } from './OrderListFilters'
import { OrderListTable } from './OrderListTable'
import {
  defaultOrderQuery,
  type AdminOrderFilters,
  type AdminOrderQuery,
  type AdminOrderResult,
} from './types'
import { useAdminOrders } from './useAdminOrders'

const buttonClass =
  'min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50'

function OrderPagination({
  result,
  updating,
  onPage,
}: {
  updating: boolean
  result: AdminOrderResult
  onPage: (page: number) => void
}) {
  const m = messages.adminOrderManagement
  const start = (result.page - 1) * result.page_size + 1
  const end = Math.min(result.page * result.page_size, result.total)
  return (
    <nav
      aria-label={m.pagination}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--admin-color-border)] px-4 py-3"
    >
      <p aria-live="polite" className="text-sm text-[color:var(--admin-color-muted)] tabular-nums">
        {result.total === 0
          ? m.zero
          : m.range(
              orderNumberFormat.format(start),
              orderNumberFormat.format(end),
              orderNumberFormat.format(result.total),
            )}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={updating || result.page <= 1}
          onClick={() => onPage(result.page - 1)}
          className={buttonClass}
        >
          {m.previous}
        </button>
        <button
          type="button"
          disabled={updating || end >= result.total}
          onClick={() => onPage(result.page + 1)}
          className={buttonClass}
        >
          {m.next}
        </button>
      </div>
    </nav>
  )
}

export function AdminOrderList() {
  const m = messages.adminOrderManagement
  const [filters, setFilters] = useState<AdminOrderFilters>(defaultOrderQuery)
  const [query, setQuery] = useState<AdminOrderQuery>(defaultOrderQuery)
  const [error, setError] = useState('')
  const orders = useAdminOrders(query)
  const isDemo = orders.source === 'demo'
  function apply() {
    if (!validOrderDateRange(filters.date_from, filters.date_to)) {
      setError(m.invalidDateRange)
      return
    }
    setError('')
    setQuery({ ...filters, q: filters.q.trim(), page: 1, page_size: defaultOrderQuery.page_size })
  }
  function reset() {
    setFilters(defaultOrderQuery)
    setQuery(defaultOrderQuery)
    setError('')
  }

  if (!orders.isPlaceholderData && orders.data && orders.data.page === query.page) {
    const lastPage = Math.max(1, Math.ceil(orders.data.total / orders.data.page_size))
    if (query.page > lastPage) setQuery({ ...query, page: lastPage })
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{m.title}</h1>
        {isDemo && (
          <span className="rounded-sm border border-[color:var(--admin-color-border)] px-2.5 py-1 text-xs font-medium text-[color:var(--admin-color-muted)]">
            {m.demo}
          </span>
        )}
      </div>
      <div className="mt-5 min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]">
        {!isDemo ? (
          <p role="status" className="px-4 py-5 text-sm text-[color:var(--admin-color-muted)]">
            {m.unavailable}
          </p>
        ) : (
          <>
            <OrderListFilters
              filters={filters}
              error={error}
              onChange={setFilters}
              onApply={apply}
              onReset={reset}
            />
            {orders.isPending && (
              <p role="status" className="px-4 py-8 text-sm text-[color:var(--admin-color-muted)]">
                {m.loading}
              </p>
            )}
            {orders.isError && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-5">
                <p role="alert" className="text-sm text-red-700">
                  {m.error}
                </p>
                <button
                  type="button"
                  disabled={orders.isFetching}
                  onClick={() => void orders.refetch()}
                  className={buttonClass}
                >
                  {m.retry}
                </button>
              </div>
            )}
            {orders.data && (
              <div aria-busy={orders.isPlaceholderData}>
                {orders.data.items.length > 0 ? (
                  <OrderListTable orders={orders.data.items} />
                ) : (
                  <p
                    role="status"
                    className="px-4 py-10 text-center text-sm text-[color:var(--admin-color-muted)]"
                  >
                    {m.empty}
                  </p>
                )}
                <OrderPagination
                  result={orders.data}
                  updating={orders.isPlaceholderData}
                  onPage={(page) => setQuery((current) => ({ ...current, page }))}
                />
              </div>
            )}
          </>
        )}
      </div>
    </>
  )
}
