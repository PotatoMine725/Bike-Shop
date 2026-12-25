import type { ReactNode } from 'react'

import { messages } from '@/lib/messages'

import type { AdminProduct } from './types'

const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })

export function ProductListTable({
  products,
  renderActions,
}: {
  products: readonly AdminProduct[]
  renderActions?: (product: AdminProduct) => ReactNode
}) {
  return (
    <div
      role="region"
      aria-label={messages.adminProductTable}
      tabIndex={0}
      className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
    >
      <table className="w-full min-w-[820px] text-sm">
        <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-xs text-[color:var(--admin-color-muted)]">
          <tr>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {messages.products}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {messages.adminProductTypeColumn}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {messages.adminProductCategory}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {messages.adminProductBrand}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-semibold whitespace-nowrap">
              {messages.adminProductPrice}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-semibold whitespace-nowrap">
              {messages.adminProductStock}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold whitespace-nowrap">
              {messages.adminProductStatus}
            </th>
            {renderActions && (
              <th scope="col" className="px-4 py-3 text-left font-semibold whitespace-nowrap">
                {messages.productManagement.actions}
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-[color:var(--admin-color-border)]">
          {products.map((product) => (
            <tr key={product.id} className="hover:bg-[var(--admin-color-background)]">
              <th scope="row" className="max-w-64 px-4 py-3 text-left font-medium break-words">
                {product.name}
                <div className="mt-0.5 text-xs font-normal text-[color:var(--admin-color-muted)]">
                  {product.slug}
                </div>
              </th>
              <td className="px-4 py-3 text-[color:var(--admin-color-muted)]">
                {messages.adminProductTypeLabels[product.type]}
              </td>
              <td className="px-4 py-3">{product.category_name}</td>
              <td className="px-4 py-3">{product.brand_name}</td>
              <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">
                {numberFormat.format(product.min_price)}đ
              </td>
              <td
                className={`px-4 py-3 text-right font-medium tabular-nums ${product.stock === 0 ? 'text-red-700' : ''}`}
              >
                {numberFormat.format(product.stock)}
              </td>
              <td className="px-4 py-3 whitespace-nowrap">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${product.is_active ? 'text-green-800' : 'text-[color:var(--admin-color-muted)]'}`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${product.is_active ? 'bg-green-600' : 'bg-neutral-400'}`}
                  />
                  {product.is_active ? messages.adminProductActive : messages.adminProductInactive}
                </span>
              </td>
              {renderActions && <td className="px-4 py-3">{renderActions(product)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
