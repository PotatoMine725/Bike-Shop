import type { FormEvent } from 'react'
import { messages } from '@/lib/messages'
import type { AdminUserFilters } from './types'

interface UserListFiltersProps {
  filters: AdminUserFilters
  onChange: (filters: AdminUserFilters) => void
  onApply: () => void
  onReset: () => void
}
const field =
  'mt-1.5 min-h-10 w-full min-w-0 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-3 text-sm font-normal text-[color:var(--admin-color-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)]'

export function UserListFilters({ filters, onChange, onApply, onReset }: UserListFiltersProps) {
  const m = messages.adminUserManagement
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onApply()
  }
  return (
    <form
      onSubmit={submit}
      className="grid min-w-0 gap-3 border-b border-[color:var(--admin-color-border)] p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
    >
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {m.search}
        <input
          type="search"
          placeholder={m.searchPlaceholder}
          value={filters.q}
          onChange={(event) => onChange({ ...filters, q: event.target.value })}
          className={field}
        />
      </label>
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {m.role}
        <select
          value={filters.role}
          onChange={(event) =>
            onChange({ ...filters, role: event.target.value as AdminUserFilters['role'] })
          }
          className={field}
        >
          <option value="all">{m.allRoles}</option>
          <option value="customer">{m.roles.customer}</option>
          <option value="admin">{m.roles.admin}</option>
        </select>
      </label>
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {m.status}
        <select
          value={filters.status}
          onChange={(event) =>
            onChange({ ...filters, status: event.target.value as AdminUserFilters['status'] })
          }
          className={field}
        >
          <option value="all">{m.allStatuses}</option>
          <option value="active">{m.active}</option>
          <option value="inactive">{m.inactive}</option>
        </select>
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <button
          type="submit"
          className="min-h-10 rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
        >
          {m.apply}
        </button>
        <button
          type="button"
          onClick={onReset}
          className="min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
        >
          {m.reset}
        </button>
      </div>
    </form>
  )
}
