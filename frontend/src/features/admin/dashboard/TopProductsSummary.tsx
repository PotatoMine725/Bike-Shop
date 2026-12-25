import { useId } from 'react'

import { messages } from '@/lib/messages'

import { dashboardNumberFormat } from './numberFormat'
import type { TopProductStat } from './productStats'

export function TopProductsSummary({ products }: { products: readonly TopProductStat[] }) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]"
    >
      <h2
        id={titleId}
        className="border-b border-[color:var(--admin-color-border)] px-4 py-3 text-sm font-semibold sm:px-5"
      >
        {messages.adminStatsTopProducts}
      </h2>
      {products.length === 0 ? (
        <p className="px-4 py-5 text-sm text-[color:var(--admin-color-muted)] sm:px-5">
          {messages.adminStatsNoTopProducts}
        </p>
      ) : (
        <div
          role="region"
          aria-label={messages.adminStatsTopProductsTable}
          tabIndex={0}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
        >
          <table className="w-full text-sm">
            <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-[color:var(--admin-color-muted)]">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-left font-medium sm:px-5">
                  {messages.products}
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-right font-medium whitespace-nowrap sm:px-5"
                >
                  {messages.adminStatsQuantitySold}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--admin-color-border)]">
              {products.map((product) => (
                <tr key={product.product_id}>
                  <th scope="row" className="px-4 py-2.5 text-left font-medium break-words sm:px-5">
                    {product.product_name}
                  </th>
                  <td className="px-4 py-2.5 text-right tabular-nums sm:px-5">
                    {dashboardNumberFormat.format(product.quantity_sold)}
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
