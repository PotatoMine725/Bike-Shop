import { useId, type FormEvent } from 'react'
import { messages } from '@/lib/messages'
import { ADMIN_ORDER_STATUSES, type AdminOrderFilters } from './types'

interface OrderListFiltersProps {
  filters: AdminOrderFilters
  error: string
  onChange: (filters: AdminOrderFilters) => void
  onApply: () => void
  onReset: () => void
}

const fieldClass =
  'mt-1.5 min-h-10 w-full min-w-0 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-3 text-sm font-normal text-[color:var(--admin-color-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)] aria-invalid:border-red-600'

export function OrderListFilters({
  filters,
  error,
  onChange,
  onApply,
  onReset,
}: OrderListFiltersProps) {
  const errorId = useId()
  const m = messages.adminOrderManagement
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onApply()
  }
  return (
    <form
      onSubmit={submit}
      className="grid min-w-0 gap-3 border-b border-[color:var(--admin-color-border)] p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] xl:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))_auto]"
    >
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {m.search}
        <input
          type="search"
          value={filters.q}
          placeholder={m.searchPlaceholder}
          onChange={(event) => onChange({ ...filters, q: event.target.value })}
          className={fieldClass}
        />
      </label>
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {m.status}
        <select
          value={filters.status}
          onChange={(event) =>
            onChange({ ...filters, status: event.target.value as AdminOrderFilters['status'] })
          }
          className={fieldClass}
        >
          <option value="all">{m.allStatuses}</option>
          {ADMIN_ORDER_STATUSES.map((status) => (
            <option key={status} value={status}>
              {m.statusLabels[status]}
            </option>
          ))}
        </select>
      </label>
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {m.from}
        <input
          type="date"
          value={filters.date_from}
          onChange={(event) => onChange({ ...filters, date_from: event.target.value })}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className={fieldClass}
        />
      </label>
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {m.to}
        <input
          type="date"
          value={filters.date_to}
          onChange={(event) => onChange({ ...filters, date_to: event.target.value })}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className={fieldClass}
        />
      </label>
      <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4 xl:col-span-1">
        <button
          type="submit"
          className="min-h-10 rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold whitespace-nowrap text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
        >
          {m.apply}
        </button>
        <button
          type="button"
          onClick={onReset}
          className="min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-medium whitespace-nowrap hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
        >
          {m.reset}
        </button>
      </div>
      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-sm text-red-700 sm:col-span-2 lg:col-span-4 xl:col-span-5"
        >
          {error}
        </p>
      )}
    </form>
  )
}
