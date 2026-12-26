import { useId, useState } from 'react'

import { messages } from '@/lib/messages'

import { ConfirmDeleteDialog } from '../management/ConfirmDeleteDialog'
import { VariantForm } from './VariantForm'
import { calculateProductInventory, type ProductVariant, type VariantData } from './variant'

interface ProductVariantManagerProps {
  variants: readonly ProductVariant[]
  onSave: (data: VariantData, id?: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
}

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const action =
  'min-h-9 rounded-sm px-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50'

export function ProductVariantManager({ variants, onSave, onDelete }: ProductVariantManagerProps) {
  const titleId = useId()
  const [editing, setEditing] = useState<'new' | ProductVariant | null>(null)
  const [deleting, setDeleting] = useState<ProductVariant | null>(null)
  const [feedback, setFeedback] = useState('')
  const inventory = calculateProductInventory(variants)

  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--admin-color-border)] px-4 py-3 sm:px-5">
        <div>
          <h2 id={titleId} className="text-sm font-semibold">
            {messages.productVariants.title}
          </h2>
          <p className="mt-1 text-xs text-[color:var(--admin-color-muted)]">
            {messages.productVariants.minPrice} {number.format(inventory.min_price)}đ ·{' '}
            {messages.productVariants.totalStock} {number.format(inventory.stock)}
          </p>
        </div>
        <button
          type="button"
          disabled={editing !== null}
          onClick={() => {
            setFeedback('')
            setEditing('new')
          }}
          className="min-h-10 rounded-sm bg-[var(--admin-color-brand)] px-3 text-sm font-semibold text-[color:var(--admin-color-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50"
        >
          {messages.productVariants.add}
        </button>
      </div>
      {feedback && (
        <p role="status" className="px-4 py-2 text-sm text-green-800">
          {feedback}
        </p>
      )}
      {variants.length === 0 ? (
        <p className="px-4 py-5 text-sm text-[color:var(--admin-color-muted)]">
          {messages.productVariants.empty}
        </p>
      ) : (
        <div
          role="region"
          aria-label={messages.productVariants.table}
          tabIndex={0}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
        >
          <table className="w-full min-w-[650px] text-sm">
            <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-xs text-[color:var(--admin-color-muted)]">
              <tr>
                <th scope="col" className="px-4 py-3 text-left font-medium">
                  {messages.productVariants.sku}
                </th>
                <th scope="col" className="px-4 py-3 text-left font-medium">
                  {messages.productVariants.attributes}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {messages.productVariants.price}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {messages.productVariants.stock}
                </th>
                <th scope="col" className="px-4 py-3 text-left font-medium">
                  {messages.productManagement.actions}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[color:var(--admin-color-border)]">
              {variants.map((variant) => (
                <tr key={variant.id}>
                  <th scope="row" className="px-4 py-3 text-left font-medium">
                    {variant.sku}
                  </th>
                  <td className="px-4 py-3">
                    {[variant.attributes.size, variant.attributes.color]
                      .filter(Boolean)
                      .join(' / ') || messages.productVariants.missing}
                  </td>
                  <td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">
                    {number.format(variant.price)}đ
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {number.format(variant.stock)}
                  </td>
                  <td className="px-4 py-2">
                    <div className="flex gap-1">
                      <button
                        type="button"
                        disabled={editing !== null}
                        aria-label={messages.productManagement.editLabel(variant.sku)}
                        onClick={() => {
                          setFeedback('')
                          setEditing(variant)
                        }}
                        className={`${action} text-[color:var(--admin-color-accent)]`}
                      >
                        {messages.productManagement.edit}
                      </button>
                      <button
                        type="button"
                        disabled={editing !== null}
                        aria-label={messages.productManagement.deleteLabel(variant.sku)}
                        onClick={() => setDeleting(variant)}
                        className={`${action} text-red-700`}
                      >
                        {messages.productManagement.delete}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <VariantForm
          key={editing === 'new' ? 'new' : editing.id}
          variant={editing === 'new' ? undefined : editing}
          onCancel={() => setEditing(null)}
          onSave={async (data) => {
            await onSave(data, editing === 'new' ? undefined : editing.id)
            setEditing(null)
            setFeedback(messages.productVariants.saveSuccess)
          }}
        />
      )}
      {deleting && (
        <ConfirmDeleteDialog
          title={messages.productVariants.deleteTitle}
          description={messages.productVariants.deleteDescription(deleting.sku)}
          errorMessage={messages.productVariants.deleteError}
          onConfirm={async () => {
            await onDelete(deleting.id)
            setFeedback(messages.productVariants.deleteSuccess)
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </section>
  )
}
