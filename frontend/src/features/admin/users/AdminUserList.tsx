import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { messages } from '@/lib/messages'
import {
  defaultUserQuery,
  type AdminUserFilters,
  type AdminUserQuery,
  type AdminUserResult,
} from './types'
import { adminUserListKey, useAdminUsers, useAdminUserActions } from './useAdminUsers'
import { UserActionDialog, type UserAction } from './UserActionDialog'
import { UserListFilters } from './UserListFilters'
import { UserListTable } from './UserListTable'

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const button =
  'min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50'

function UserPagination({
  result,
  onPage,
}: {
  result: AdminUserResult
  onPage: (page: number) => void
}) {
  const m = messages.adminUserManagement,
    start = (result.page - 1) * result.size + 1,
    end = Math.min(result.page * result.size, result.total)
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
          className={button}
        >
          {m.previous}
        </button>
        <button
          type="button"
          disabled={end >= result.total}
          onClick={() => onPage(result.page + 1)}
          className={button}
        >
          {m.next}
        </button>
      </div>
    </nav>
  )
}

export function AdminUserList() {
  const m = messages.adminUserManagement
  const [filters, setFilters] = useState<AdminUserFilters>(defaultUserQuery)
  const [query, setQuery] = useState<AdminUserQuery>(defaultUserQuery)
  const [action, setAction] = useState<UserAction | null>(null)
  const [feedback, setFeedback] = useState('')
  const users = useAdminUsers(query),
    mutation = useAdminUserActions(),
    client = useQueryClient()
  const isDemo = users.source === 'demo'
  function apply() {
    setQuery({ ...filters, q: filters.q.trim(), page: 1, size: defaultUserQuery.size })
  }
  function reset() {
    setFilters(defaultUserQuery)
    setQuery(defaultUserQuery)
  }
  async function confirm() {
    if (!action) return
    const { user, patch } = action
    await mutation.mutateAsync({ id: user.id, patch })
    setFeedback(
      'role' in patch
        ? m.roleSuccess(user.username)
        : patch.is_active
          ? m.unlockSuccess(user.username)
          : m.lockSuccess(user.username),
    )
    setQuery((current) => {
      const result = client.getQueryData<AdminUserResult>(adminUserListKey(current))
      if (!result) return current
      const last = Math.max(1, Math.ceil(result.total / result.size))
      return current.page > last ? { ...current, page: last } : current
    })
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{m.title}</h1>
        {isDemo && (
          <span className="rounded-sm border border-[color:var(--admin-color-border)] px-2.5 py-1 text-xs font-medium text-[color:var(--admin-color-muted)]">
            {m.demo}
          </span>
        )}
      </div>
      {isDemo && feedback && (
        <p
          role="status"
          className="mt-4 rounded-sm border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
        >
          {feedback}
        </p>
      )}
      <div className="mt-5 min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]">
        {!isDemo ? (
          <p role="status" className="px-4 py-5 text-sm text-[color:var(--admin-color-muted)]">
            {m.unavailable}
          </p>
        ) : (
          <>
            <UserListFilters
              filters={filters}
              onChange={setFilters}
              onApply={apply}
              onReset={reset}
            />
            {users.isPending && (
              <p role="status" className="px-4 py-8 text-sm text-[color:var(--admin-color-muted)]">
                {m.loading}
              </p>
            )}
            {users.isError && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-5">
                <p role="alert" className="text-sm text-red-700">
                  {m.error}
                </p>
                <button
                  type="button"
                  disabled={users.isFetching}
                  onClick={() => void users.refetch()}
                  className={button}
                >
                  {m.retry}
                </button>
              </div>
            )}
            {users.data && (
              <>
                {users.data.items.length ? (
                  <UserListTable
                    users={users.data.items}
                    currentAdminId={users.currentAdminId}
                    onAction={(user, patch) => {
                      setFeedback('')
                      setAction({ user, patch })
                    }}
                  />
                ) : (
                  <p
                    role="status"
                    className="px-4 py-10 text-center text-sm text-[color:var(--admin-color-muted)]"
                  >
                    {m.empty}
                  </p>
                )}
                <UserPagination
                  result={users.data}
                  onPage={(page) => setQuery((query) => ({ ...query, page }))}
                />
              </>
            )}
          </>
        )}
      </div>
      {action && (
        <UserActionDialog action={action} onConfirm={confirm} onClose={() => setAction(null)} />
      )}
    </>
  )
}
