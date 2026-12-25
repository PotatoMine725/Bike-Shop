import { type ReactNode, useState } from 'react'

import { messages } from '@/lib/messages'

import { DashboardSummary } from './DashboardSummary'
import { DateRangeFilter } from './DateRangeFilter'
import { getDefaultDateRange } from './dates'
import { LowStockSummary } from './LowStockSummary'
import { OrderStatusSummary } from './OrderStatusSummary'
import { TopProductsSummary } from './TopProductsSummary'
import { useDashboardStats } from './useDashboardStats'

interface DashboardStatsViewProps {
  title: string
  children?: ReactNode
}

const noticeClassName =
  'rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-4 py-3 text-sm text-[color:var(--admin-color-muted)]'

export function DashboardStatsView({ title, children }: DashboardStatsViewProps) {
  const [range, setRange] = useState(getDefaultDateRange)
  const query = useDashboardStats(range)
  const unavailable = query.source === 'unavailable'
  const stats = unavailable ? undefined : query.data

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {!unavailable && (
            <p className="mt-1 text-sm text-[color:var(--admin-color-muted)] tabular-nums">
              {range.from.split('-').reverse().join('/')} –{' '}
              {range.to.split('-').reverse().join('/')}
            </p>
          )}
        </div>
        {!unavailable && <DateRangeFilter range={range} onApply={setRange} />}
      </div>

      <div className="mt-5 space-y-3">
        {unavailable && (
          <p role="status" className={noticeClassName}>
            {messages.adminStatsUnavailable}
          </p>
        )}
        {!unavailable && query.isPending && (
          <p role="status" className={noticeClassName}>
            {messages.adminStatsLoading}
          </p>
        )}
        {!unavailable && query.isError && (
          <div className={`${noticeClassName} flex flex-wrap items-center justify-between gap-3`}>
            <p role="alert" className="text-red-700">
              {messages.adminStatsError}
            </p>
            <button
              type="button"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
              className="min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-3 font-semibold text-[color:var(--admin-color-accent)] hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)] disabled:opacity-60"
            >
              {messages.adminStatsRetry}
            </button>
          </div>
        )}

        {stats && (
          <>
            {stats.total_orders === 0 && (
              <p role="status" className={noticeClassName}>
                {messages.adminStatsEmpty}
              </p>
            )}
            {query.isFetching && (
              <p role="status" className="text-sm text-[color:var(--admin-color-muted)]">
                {messages.adminStatsUpdating}
              </p>
            )}
            <DashboardSummary
              revenue={stats.revenue}
              totalOrders={stats.total_orders}
              isDemo={query.source === 'demo'}
            />
          </>
        )}
      </div>

      {(stats || children) && (
        <div
          className={`mt-4 ${stats && children ? 'grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]' : 'space-y-4'}`}
        >
          {stats && <OrderStatusSummary counts={stats.orders_by_status} />}
          {children}
        </div>
      )}

      {stats && (
        <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          <TopProductsSummary products={stats.top_products} />
          <LowStockSummary variants={stats.low_stock_variants} />
        </div>
      )}
    </>
  )
}
