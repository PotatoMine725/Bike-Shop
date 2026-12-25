import { useId } from 'react'

import { messages } from '@/lib/messages'

import { dashboardNumberFormat } from './numberFormat'
import type { LowStockVariant } from './productStats'

export function LowStockSummary({ variants }: { variants: readonly LowStockVariant[] }) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[color:var(--admin-color-border)] px-4 py-3 sm:px-5">
        <h2 id={titleId} className="text-sm font-semibold">
          {messages.adminStatsLowStock}
        </h2>
        <span className="text-xs text-[color:var(--admin-color-muted)]">
          {messages.adminStatsCurrentStock}
        </span>
      </div>
      {variants.length === 0 ? (
        <p className="px-4 py-5 text-sm text-[color:var(--admin-color-muted)] sm:px-5">
          {messages.adminStatsNoLowStock}
        </p>
      ) : (
        <div
          role="region"
          aria-label={messages.adminStatsLowStockTable}
          tabIndex={0}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
        >
          <table className="w-full min-w-88 text-sm">
            <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-[color:var(--admin-color-muted)]">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-left font-medium sm:px-5">
                  {messages.adminStatsSku}
                </th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium sm:px-5">
                  {messages.products}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-right font-medium whitespace-nowrap sm:px-5"
                >
                  {messages.adminStatsStock}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--admin-color-border)]">
              {variants.map((variant) => (
                <tr key={variant.sku}>
                  <th
                    scope="row"
                    className="px-4 py-2.5 text-left text-xs font-medium break-words sm:px-5"
                  >
                    {variant.sku}
                  </th>
                  <td className="px-4 py-2.5 break-words sm:px-5">
                    <div className="font-medium">{variant.product_name}</div>
                    <div className="text-xs text-[color:var(--admin-color-muted)]">
                      {variant.variant_label}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right sm:px-5">
                    <div className="font-semibold tabular-nums">
                      {dashboardNumberFormat.format(variant.stock)}
                    </div>
                    <div
                      className={`text-xs whitespace-nowrap ${variant.stock === 0 ? 'text-red-700' : 'text-[color:var(--admin-color-accent)]'}`}
                    >
                      {variant.stock === 0
                        ? messages.adminStatsOutOfStock
                        : messages.adminStatsNearlyOutOfStock}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
