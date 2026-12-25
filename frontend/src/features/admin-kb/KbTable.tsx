import { messages } from '@/lib/messages'

import { isManagedDocument, type KbDocument } from './types'

interface KbTableProps {
  documents: readonly KbDocument[]
  busy: boolean
  onEdit: (doc: KbDocument) => void
  onDelete: (doc: KbDocument) => void
  onToggle: (doc: KbDocument) => void
  onReindex: (doc: KbDocument) => void
}

const rowAction =
  'min-h-9 rounded-sm px-2 text-xs font-medium whitespace-nowrap hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)] disabled:cursor-not-allowed disabled:opacity-40'

const dateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

function formatUpdatedAt(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : dateTime.format(date)
}

export function KbTable({ documents, busy, onEdit, onDelete, onToggle, onReindex }: KbTableProps) {
  const m = messages.adminKb
  return (
    <div
      role="region"
      aria-label={m.table}
      tabIndex={0}
      className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
    >
      <table aria-label={m.table} className="w-full min-w-[860px] text-sm">
        <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-xs text-[color:var(--admin-color-muted)]">
          <tr>
            {[m.colTitle, m.colType, m.colStatus, m.colUpdated, m.colActions].map((label) => (
              <th key={label} scope="col" className="px-4 py-3 text-left font-semibold">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[color:var(--admin-color-border)]">
          {documents.map((doc) => {
            const managed = isManagedDocument(doc)
            return (
              <tr key={doc.id} className="hover:bg-[var(--admin-color-background)]">
                <th scope="row" className="max-w-72 px-4 py-3 text-left font-medium break-words">
                  {doc.title}
                  {managed && (
                    <p
                      title={m.managedHint}
                      className="mt-0.5 text-xs font-normal text-[color:var(--admin-color-muted)]"
                    >
                      {m.managed}
                    </p>
                  )}
                </th>
                <td className="px-4 py-3">{m.types[doc.source_type]}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={doc.is_active}
                      aria-label={m.toggleLabel(doc.title)}
                      disabled={busy || managed}
                      onClick={() => onToggle(doc)}
                      className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-[color:var(--admin-color-border)] bg-neutral-200 transition-colors aria-checked:bg-[var(--admin-color-brand)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    >
                      <span
                        aria-hidden="true"
                        className={`size-4 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${doc.is_active ? 'translate-x-6' : 'translate-x-1'}`}
                      />
                    </button>
                    <span className="text-xs">{doc.is_active ? m.active : m.inactive}</span>
                    {!doc.indexed && (
                      <span className="rounded-sm bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                        {m.indexing}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[color:var(--admin-color-muted)]">
                  {formatUpdatedAt(doc.updated_at)}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      aria-label={m.editLabel(doc.title)}
                      disabled={busy || managed}
                      onClick={() => onEdit(doc)}
                      className={`${rowAction} text-[color:var(--admin-color-accent)]`}
                    >
                      {m.edit}
                    </button>
                    {!doc.indexed && !managed && (
                      <button
                        type="button"
                        aria-label={m.reindexLabel(doc.title)}
                        disabled={busy}
                        onClick={() => onReindex(doc)}
                        className={rowAction}
                      >
                        {m.reindex}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={m.removeLabel(doc.title)}
                      disabled={busy || managed}
                      onClick={() => onDelete(doc)}
                      className={`${rowAction} text-[color:var(--admin-color-danger)]`}
                    >
                      {m.remove}
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
