import { useState, type FormEvent } from 'react'

import { ApiError } from '@/api/client'
import { messages } from '@/lib/messages'

import { kbErrorMessage } from './errors'
import { KbDeleteDialog } from './KbDeleteDialog'
import { KbForm } from './KbForm'
import { KbTable } from './KbTable'
import { field, primaryButton, secondaryButton } from './styles'
import {
  defaultKbQuery,
  kbSourceTypes,
  type KbDocument,
  type KbDocumentCreate,
  type KbDocumentList,
  type KbQuery,
} from './types'
import {
  useCreateKbDocument,
  useDeleteKbDocument,
  useKbDocuments,
  useReindexKbDocument,
  useUpdateKbDocument,
} from './useKbDocuments'

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })

type Notice = { kind: 'success' | 'error'; text: string }
type FormState = { mode: 'create' } | { mode: 'edit'; document: KbDocument } | null

function Pagination({
  result,
  onPage,
}: {
  result: KbDocumentList
  onPage: (page: number) => void
}) {
  const m = messages.adminKb
  const start = (result.page - 1) * result.size + 1
  const end = Math.min(result.page * result.size, result.total)
  return (
    <nav
      aria-label={m.pagination}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--admin-color-border)] px-4 py-3"
    >
      <p aria-live="polite" className="text-sm tabular-nums text-[color:var(--admin-color-muted)]">
        {result.total === 0
          ? m.zero
          : m.range(number.format(start), number.format(end), number.format(result.total))}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={result.page <= 1}
          onClick={() => onPage(result.page - 1)}
          className={secondaryButton}
        >
          {m.previous}
        </button>
        <button
          type="button"
          disabled={end >= result.total}
          onClick={() => onPage(result.page + 1)}
          className={secondaryButton}
        >
          {m.next}
        </button>
      </div>
    </nav>
  )
}

export function KbPage() {
  const m = messages.adminKb
  const [query, setQuery] = useState<KbQuery>(defaultKbQuery)
  const [search, setSearch] = useState('')
  const [form, setForm] = useState<FormState>(null)
  const [deleting, setDeleting] = useState<KbDocument | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const documents = useKbDocuments(query)
  const create = useCreateKbDocument()
  const update = useUpdateKbDocument()
  const remove = useDeleteKbDocument()
  const reindex = useReindexKbDocument()
  const busy = create.isPending || update.isPending || remove.isPending || reindex.isPending

  const forbidden = documents.error instanceof ApiError && documents.error.status === 403

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setQuery((current) => ({ ...current, q: search.trim(), page: 1 }))
  }

  function resetFilters() {
    setSearch('')
    setQuery(defaultKbQuery)
  }

  async function save(values: KbDocumentCreate) {
    if (form?.mode === 'edit') {
      const { title, content, is_active } = values
      await update.mutateAsync({ id: form.document.id, patch: { title, content, is_active } })
      setNotice({ kind: 'success', text: m.updated(values.title) })
    } else {
      await create.mutateAsync(values)
      setNotice({ kind: 'success', text: m.created(values.title) })
    }
    setForm(null)
  }

  async function toggle(doc: KbDocument) {
    setNotice(null)
    const next = !doc.is_active
    try {
      await update.mutateAsync({ id: doc.id, patch: { is_active: next } })
      setNotice({ kind: 'success', text: next ? m.toggledOn(doc.title) : m.toggledOff(doc.title) })
    } catch (error) {
      setNotice({ kind: 'error', text: kbErrorMessage(error) })
    }
  }

  async function requestReindex(doc: KbDocument) {
    setNotice(null)
    try {
      await reindex.mutateAsync(doc.id)
      setNotice({ kind: 'success', text: m.reindexQueued(doc.title) })
    } catch (error) {
      setNotice({ kind: 'error', text: kbErrorMessage(error) })
    }
  }

  async function confirmDelete() {
    if (!deleting) return
    await remove.mutateAsync(deleting.id)
    setNotice({ kind: 'success', text: m.deleted(deleting.title) })
    setQuery((current) => {
      const result = documents.data
      if (!result || result.items.length > 1 || current.page <= 1) return current
      return { ...current, page: current.page - 1 }
    })
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{m.title}</h1>
        {!forbidden && (
          <button
            type="button"
            disabled={form !== null}
            onClick={() => {
              setNotice(null)
              setForm({ mode: 'create' })
            }}
            className={primaryButton}
          >
            {m.add}
          </button>
        )}
      </div>
      <p className="mt-2 max-w-3xl text-sm text-[color:var(--admin-color-muted)]">{m.intro}</p>
      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`mt-4 rounded-sm border px-4 py-3 text-sm ${notice.kind === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-800'}`}
        >
          {notice.text}
        </p>
      )}
      <div className="mt-5 min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]">
        {forbidden ? (
          <p role="alert" className="px-4 py-5 text-sm text-red-700">
            {m.forbidden}
          </p>
        ) : (
          <>
            {form && (
              <KbForm
                key={form.mode === 'edit' ? form.document.id : 'new'}
                document={form.mode === 'edit' ? form.document : null}
                onSubmit={save}
                onCancel={() => setForm(null)}
              />
            )}
            <form
              onSubmit={applySearch}
              className="grid min-w-0 gap-3 border-b border-[color:var(--admin-color-border)] p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]"
            >
              <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
                {m.search}
                <input
                  type="search"
                  placeholder={m.searchPlaceholder}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className={field}
                />
              </label>
              <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
                {m.typeFilter}
                <select
                  value={query.source_type}
                  onChange={(event) =>
                    setQuery((current) => ({
                      ...current,
                      source_type: event.target.value as KbQuery['source_type'],
                      page: 1,
                    }))
                  }
                  className={field}
                >
                  <option value="all">{m.allTypes}</option>
                  {kbSourceTypes.map((type) => (
                    <option key={type} value={type}>
                      {m.types[type]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex flex-wrap items-end gap-2">
                <button type="submit" className={primaryButton}>
                  {m.apply}
                </button>
                <button type="button" onClick={resetFilters} className={secondaryButton}>
                  {m.reset}
                </button>
              </div>
            </form>
            {documents.isPending && (
              <p role="status" className="px-4 py-8 text-sm text-[color:var(--admin-color-muted)]">
                {m.loading}
              </p>
            )}
            {documents.isError && !documents.data && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-5">
                <p role="alert" className="text-sm text-red-700">
                  {m.loadError}
                </p>
                <button
                  type="button"
                  disabled={documents.isFetching}
                  onClick={() => void documents.refetch()}
                  className={secondaryButton}
                >
                  {m.retry}
                </button>
              </div>
            )}
            {documents.data && (
              <>
                {documents.data.items.length ? (
                  <KbTable
                    documents={documents.data.items}
                    busy={busy}
                    onEdit={(doc) => {
                      setNotice(null)
                      setForm({ mode: 'edit', document: doc })
                    }}
                    onDelete={(doc) => {
                      setNotice(null)
                      setDeleting(doc)
                    }}
                    onToggle={(doc) => void toggle(doc)}
                    onReindex={(doc) => void requestReindex(doc)}
                  />
                ) : (
                  <p className="px-4 py-10 text-center text-sm text-[color:var(--admin-color-muted)]">
                    {m.empty}
                  </p>
                )}
                <Pagination
                  result={documents.data}
                  onPage={(page) => setQuery((current) => ({ ...current, page }))}
                />
              </>
            )}
          </>
        )}
      </div>
      {deleting && (
        <KbDeleteDialog
          document={deleting}
          onConfirm={confirmDelete}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  )
}
