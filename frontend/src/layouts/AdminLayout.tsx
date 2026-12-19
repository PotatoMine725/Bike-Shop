import { Link, NavLink, Outlet } from 'react-router-dom'

import { AdminIcon, managementSections } from '@/features/admin/navigation'
import { messages } from '@/lib/messages'

const navigationItems = [
  { path: '', title: messages.adminOverview, icon: 'overview' as const },
  ...managementSections,
]

export function AdminLayout() {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 md:grid md:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="bg-slate-900 px-4 py-6 text-slate-100 md:sticky md:top-0 md:h-dvh md:overflow-auto">
        <div className="flex items-center gap-3 px-2 pb-8">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
            <svg
              aria-hidden="true"
              viewBox="0 0 40 26"
              className="w-7"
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
          <div>
            <p className="text-lg font-bold tracking-tight text-white">{messages.appName}</p>
            <p className="text-xs font-medium text-slate-400">{messages.adminTitle}</p>
          </div>
        </div>
        <nav aria-label={messages.adminNavigation} className="space-y-1.5">
          {navigationItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path ? `/admin/${item.path}` : '/admin'}
              end
              className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300 aria-[current=page]:bg-blue-600 aria-[current=page]:font-semibold aria-[current=page]:text-white motion-reduce:transition-none"
            >
              <AdminIcon name={item.icon} className="size-5 shrink-0" />
              {item.title}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-17 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 sm:px-8">
          <p className="text-sm font-semibold text-slate-700">{messages.adminWorkspace}</p>
          <Link
            to="/"
            className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <AdminIcon name="store" className="size-4" />
            {messages.adminStorefront}
          </Link>
        </header>
        <main className="mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:py-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
