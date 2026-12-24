import { useId } from 'react'

import { messages } from '@/lib/messages'

import { dashboardNumberFormat } from './numberFormat'
import { ORDER_STATUSES, type DashboardStats } from './types'

export function OrderStatusSummary({ counts }: { counts: DashboardStats['orders_by_status'] }) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      className="overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]"
    >
      <h2
        id={titleId}
        className="border-b border-[color:var(--admin-color-border)] px-4 py-3 text-sm font-semibold sm:px-5"
      >
        {messages.adminStatsOrderStatuses}
      </h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-[color:var(--admin-color-muted)]">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-left font-medium sm:px-5">
                {messages.adminStatsStatus}
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium sm:px-5">
                {messages.adminStatsOrderCount}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[color:var(--admin-color-border)]">
            {ORDER_STATUSES.map((status) => (
              <tr key={status}>
                <th scope="row" className="px-4 py-2.5 text-left font-medium sm:px-5">
                  {messages.adminOrderStatuses[status]}
                </th>
                <td className="px-4 py-2.5 text-right tabular-nums sm:px-5">
                  {dashboardNumberFormat.format(counts[status])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
