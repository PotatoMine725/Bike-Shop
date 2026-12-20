import { useId } from 'react'

import { messages } from '@/lib/messages'

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })

interface DashboardSummaryProps {
  revenue: number
  totalOrders: number
  isDemo: boolean
}

export function DashboardSummary({ revenue, totalOrders, isDemo }: DashboardSummaryProps) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      className="overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--admin-color-border)] px-4 py-3 sm:px-5">
        <h2 id={titleId} className="text-sm font-semibold">
          {messages.adminStatsTitle}
        </h2>
        {isDemo && (
          <span className="text-xs font-medium text-[color:var(--admin-color-accent)]">
            {messages.adminStatsDemo}
          </span>
        )}
      </header>

      <dl className="grid divide-y divide-[color:var(--admin-color-border)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="min-w-0 px-4 py-5 sm:px-5">
          <dt className="text-sm text-[color:var(--admin-color-muted)]">
            {messages.adminStatsRevenue}
          </dt>
          <dd className="mt-2 text-2xl leading-tight font-semibold tracking-tight break-words tabular-nums sm:text-3xl">
            {numberFormat.format(revenue)}đ
          </dd>
        </div>
        <div className="min-w-0 px-4 py-5 sm:px-5">
          <dt className="text-sm text-[color:var(--admin-color-muted)]">
            {messages.adminStatsTotalOrders}
          </dt>
          <dd className="mt-2 text-2xl leading-tight font-semibold tracking-tight break-words tabular-nums sm:text-3xl">
            {numberFormat.format(totalOrders)}
          </dd>
        </div>
      </dl>
    </section>
  )
}
