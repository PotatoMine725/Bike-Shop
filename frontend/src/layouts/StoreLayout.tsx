import { NavLink, Outlet } from 'react-router-dom'

import { messages } from '@/lib/messages'

const linkStyle =
  'flex min-h-14 items-center gap-2 border-b-2 border-transparent hover:text-blue-700 aria-[current=page]:border-blue-700 aria-[current=page]:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700'

export function StoreLayout() {
  return (
    <div className="mx-auto max-w-5xl px-4 text-slate-900 sm:px-8">
      <nav className="flex flex-wrap gap-x-4 border-b border-slate-200 text-sm font-semibold sm:gap-x-8 sm:text-base">
        <NavLink to="/" end className={linkStyle}>
          <svg
            aria-hidden="true"
            viewBox="0 0 40 26"
            className="w-8 text-blue-700 sm:w-10"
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
          {messages.home}
        </NavLink>
        <NavLink to="/products" className={linkStyle}>
          {messages.products}
        </NavLink>
        <NavLink to="/cart" className={linkStyle}>
          {messages.cart}
        </NavLink>
        <NavLink to="/login" className={linkStyle}>
          {messages.login}
        </NavLink>
      </nav>
      <main className="py-12 sm:py-20">
        <Outlet />
      </main>
    </div>
  )
}
