import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'

import { AdminIcon, managementSections } from '@/features/admin/navigation'
import { messages } from '@/lib/messages'
import '@/features/admin/theme.css'

const navigationItems = [
  { path: '', title: messages.adminOverview, icon: 'overview' as const },
  ...managementSections,
]

export function AdminLayout() {
  const { pathname } = useLocation()
  const [openPath, setOpenPath] = useState<string | null>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const mainContent = useRef<HTMLElement>(null)
  const previousPath = useRef(pathname)
  const menuOpen = openPath === pathname

  if (openPath !== null && openPath !== pathname) {
    setOpenPath(null)
  }

  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname
      mainContent.current?.focus()
    }
  }, [pathname])

  function selectNavigationItem() {
    if (menuOpen) {
      setOpenPath(null)
      mainContent.current?.focus()
    }
  }

  return (
    <div
      className="admin-shell min-h-dvh bg-[var(--admin-color-background)] text-[color:var(--admin-color-text)] md:grid md:grid-cols-[14rem_minmax(0,1fr)]"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && menuOpen && !event.defaultPrevented) {
          event.preventDefault()
          setOpenPath(null)
          menuButton.current?.focus()
        }
      }}
    >
      <aside className="border-b border-[color:var(--admin-color-sidebar-border)] bg-[var(--admin-color-sidebar)] text-[color:var(--admin-color-sidebar-text)] md:sticky md:top-0 md:h-dvh md:overflow-auto md:border-r md:border-b-0">
        <div className="flex min-h-14 items-center gap-2.5 border-b border-[color:var(--admin-color-sidebar-border)] px-4 py-1.5 md:px-5 md:py-3">
          <span className="flex size-8 shrink-0 items-center justify-center text-[color:var(--admin-color-brand)]">
            <svg
              aria-hidden="true"
              viewBox="0 0 40 26"
              className="w-8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="8" cy="18" r="6.5" />
              <circle cx="32" cy="18" r="6.5" />
              <path d="M8 18 16 8h12L20 18H8Zm12 0L14 4m-3 0h6m15 14L26 2h5" />
            </svg>
          </span>
          <p className="text-lg font-extrabold tracking-tight text-white uppercase italic">
            {messages.appName}
          </p>
          <button
            ref={menuButton}
            type="button"
            aria-label={menuOpen ? messages.adminMenuClose : messages.adminMenuOpen}
            aria-expanded={menuOpen}
            aria-controls="admin-navigation"
            className="ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-[color:var(--admin-color-sidebar-text)] hover:bg-[var(--admin-color-sidebar-hover)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-nav-focus)] md:hidden"
            onClick={() => setOpenPath((current) => (current === pathname ? null : pathname))}
          >
            <AdminIcon name={menuOpen ? 'close' : 'menu'} className="size-6" />
          </button>
        </div>
        <nav
          id="admin-navigation"
          aria-label={messages.adminNavigation}
          className={`${menuOpen ? 'block' : 'hidden'} mt-4 space-y-1 px-3 pb-4 md:block`}
        >
          {navigationItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path ? `/admin/${item.path}` : '/admin'}
              end={item.path !== 'orders' && item.path !== 'products'}
              onClick={selectNavigationItem}
              className="flex min-h-10 items-center gap-3 rounded-r-sm border-l-[3px] border-transparent px-3 text-sm font-medium transition-colors hover:bg-[var(--admin-color-sidebar-hover)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-nav-focus)] aria-[current=page]:border-[color:var(--admin-nav-active-indicator)] aria-[current=page]:bg-[var(--admin-nav-active-background)] aria-[current=page]:font-semibold aria-[current=page]:text-[color:var(--admin-nav-active-text)] motion-reduce:transition-none"
            >
              <AdminIcon name={item.icon} className="size-5 shrink-0" />
              {item.title}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-medium text-[color:var(--admin-color-muted)]">
            {messages.adminWorkspace}
          </p>
          <Link
            to="/"
            className="flex min-h-10 items-center gap-2 rounded-sm px-2 text-sm font-medium text-[color:var(--admin-color-muted)] hover:bg-[var(--admin-color-background)] hover:text-[color:var(--admin-color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)]"
          >
            <AdminIcon name="store" className="size-4" />
            {messages.adminStorefront}
          </Link>
        </header>
        <main
          ref={mainContent}
          tabIndex={-1}
          className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8"
        >
          <Outlet />
        </main>
      </div>
    </div>
  )
}
