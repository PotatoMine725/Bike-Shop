import { Link, NavLink, Outlet } from 'react-router-dom'

import { AdminIcon, managementSections } from '@/features/admin/navigation'
import { messages } from '@/lib/messages'

const navigationItems = [
  { path: '', title: messages.adminOverview, icon: 'overview' as const },
  ...managementSections,
]

export function AdminLayout() {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 md:grid md:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="border-b border-slate-200 bg-white md:sticky md:top-0 md:h-dvh md:overflow-auto md:border-r md:border-b-0">
        <div className="flex min-h-14 items-center gap-2.5 border-b border-slate-200 px-5 py-3">
          <span className="flex size-8 shrink-0 items-center justify-center text-blue-800">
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
          <p className="text-base font-semibold tracking-tight text-slate-900">
            {messages.appName}
          </p>
        </div>
        <nav aria-label={messages.adminNavigation} className="mt-4 space-y-1 px-3 pb-4">
          {navigationItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path ? `/admin/${item.path}` : '/admin'}
              end
              className="flex min-h-10 items-center gap-3 rounded-r-md border-l-[3px] border-transparent px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 aria-[current=page]:border-blue-700 aria-[current=page]:bg-slate-100 aria-[current=page]:font-semibold aria-[current=page]:text-blue-800 motion-reduce:transition-none"
            >
              <AdminIcon name={item.icon} className="size-5 shrink-0" />
              {item.title}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-medium text-slate-600">{messages.adminWorkspace}</p>
          <Link
            to="/"
            className="flex min-h-10 items-center gap-2 rounded-md px-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <AdminIcon name="store" className="size-4" />
            {messages.adminStorefront}
          </Link>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
