import type { FormEvent } from 'react'

import { messages } from '@/lib/messages'

import type { AdminProductCategory, AdminProductFilters } from './types'

interface ProductListFiltersProps {
  filters: AdminProductFilters
  categories: readonly AdminProductCategory[]
  onChange: (filters: AdminProductFilters) => void
  onApply: () => void
  onReset: () => void
}

const fieldClass =
  'mt-1.5 min-h-10 w-full min-w-0 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-3 text-sm font-normal text-[color:var(--admin-color-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)]'

export function ProductListFilters({
  filters,
  categories,
  onChange,
  onApply,
  onReset,
}: ProductListFiltersProps) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onApply()
  }

  return (
    <form
      onSubmit={submit}
      className="grid min-w-0 gap-3 border-b border-[color:var(--admin-color-border)] px-4 py-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] xl:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_auto]"
    >
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {messages.adminProductSearch}
        <input
          type="search"
          value={filters.q}
          placeholder={messages.adminProductSearchPlaceholder}
          onChange={(event) => onChange({ ...filters, q: event.target.value })}
          className={fieldClass}
        />
      </label>
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {messages.adminProductType}
        <select
          value={filters.type}
          onChange={(event) =>
            onChange({ ...filters, type: event.target.value as AdminProductFilters['type'] })
          }
          className={fieldClass}
        >
          <option value="">{messages.adminProductAllTypes}</option>
          {Object.entries(messages.adminProductTypeLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {messages.adminProductCategory}
        <select
          value={filters.category_id}
          onChange={(event) => onChange({ ...filters, category_id: event.target.value })}
          className={fieldClass}
        >
          <option value="">{messages.adminProductAllCategories}</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <label className="min-w-0 text-xs font-semibold text-[color:var(--admin-color-muted)]">
        {messages.adminProductStatus}
        <select
          value={filters.status}
          onChange={(event) =>
            onChange({ ...filters, status: event.target.value as AdminProductFilters['status'] })
          }
          className={fieldClass}
        >
          <option value="all">{messages.adminProductAllStatuses}</option>
          <option value="active">{messages.adminProductActive}</option>
          <option value="inactive">{messages.adminProductInactive}</option>
        </select>
      </label>
      <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4 xl:col-span-1">
        <button
          type="submit"
          className="min-h-10 rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold whitespace-nowrap text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
        >
          {messages.adminProductApplyFilters}
        </button>
        <button
          type="button"
          onClick={onReset}
          className="min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-medium whitespace-nowrap text-[color:var(--admin-color-muted)] hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
        >
          {messages.adminProductResetFilters}
        </button>
      </div>
    </form>
  )
}
