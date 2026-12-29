import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'

import { useAdminAuth } from '@/features/admin/auth/useAdminAuth'
import { messages } from '@/lib/messages'
import '@/features/admin/theme.css'

const shellClass =
  'admin-shell flex min-h-dvh items-center justify-center bg-[var(--admin-color-background)] p-4 text-[color:var(--admin-color-text)]'
const cardClass =
  'w-full max-w-md rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] p-6'
const primaryLinkClass =
  'inline-flex min-h-10 items-center rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]'
const secondaryButtonClass =
  'inline-flex min-h-10 items-center rounded-sm border border-[color:var(--admin-color-border)] px-4 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50'

export function AdminRoute() {
  const location = useLocation()
  const auth = useAdminAuth()
  const from = `${location.pathname}${location.search}`

  if (auth.status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from }} />
  }

  if (auth.status === 'session_expired') {
    return <Navigate to="/login" replace state={{ from, sessionExpired: true }} />
  }

  if (auth.status === 'checking') {
    return (
      <main className={shellClass}>
        <div className={cardClass}>
          <p role="status" className="text-sm text-[color:var(--admin-color-muted)]">
            {messages.adminAuthChecking}
          </p>
        </div>
      </main>
    )
  }

  if (auth.status === 'error') {
    return (
      <main className={shellClass}>
        <div className={cardClass}>
          <p role="alert" className="text-sm font-medium text-red-700">
            {messages.adminAuthError}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={auth.isFetching}
              onClick={() => void auth.refetch()}
              className={secondaryButtonClass}
            >
              {messages.adminAuthRetry}
            </button>
            <Link to="/" className={primaryLinkClass}>
              {messages.backHome}
            </Link>
          </div>
        </div>
      </main>
    )
  }

  if (auth.status === 'forbidden') {
    return (
      <main className={shellClass}>
        <div className={cardClass}>
          <h1 className="text-xl font-semibold tracking-tight">{messages.adminForbiddenTitle}</h1>
          <p className="mt-2 text-sm text-[color:var(--admin-color-muted)]">
            {messages.adminForbiddenDescription}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to="/" className={primaryLinkClass}>
              {messages.backHome}
            </Link>
            <Link to="/login" className={secondaryButtonClass}>
              {messages.adminSwitchAccount}
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return <Outlet />
}

