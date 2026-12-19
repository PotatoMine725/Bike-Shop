import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'

import { messages } from '@/lib/messages'

export function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="border-b border-slate-200 bg-white px-4 py-6 md:border-r md:border-b-0">
        <div className="px-3 pb-6">
          <p className="text-lg font-bold tracking-tight text-blue-700">{messages.appName}</p>
          <p className="mt-1 text-sm font-medium text-slate-500">{messages.adminTitle}</p>
        </div>
        <nav aria-label={messages.adminNavigation}>
          <NavLink
            to="/admin"
            end
            className="flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 aria-[current=page]:bg-blue-50 aria-[current=page]:text-blue-700"
          >
            {messages.adminOverview}
          </NavLink>
        </nav>
      </aside>
      <main className="min-w-0 px-6 py-8 sm:px-8">{children}</main>
    </div>
  )
}
