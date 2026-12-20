import { useState, useSyncExternalStore } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'

import { messages } from '@/lib/messages'

import { logout } from '@/features/auth/api'
import { clearAccessToken, getAccessToken, subscribeToAuthChanges } from '@/features/auth/session'
import { ChatWidget } from '@/features/chat'
import { clearStoredChatSession } from '@/features/chat/session'

const linkStyle =
  'flex min-h-14 items-center gap-2 border-b-2 border-transparent hover:text-blue-700 aria-[current=page]:border-blue-700 aria-[current=page]:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700'

export function StoreLayout() {
  const navigate = useNavigate()
  const accessToken = useSyncExternalStore(subscribeToAuthChanges, getAccessToken, () => null)
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    if (!accessToken) return
    setLoggingOut(true)
    setLogoutError('')
    try {
      await logout(accessToken)
      clearAccessToken()
      clearStoredChatSession()
      navigate('/login', { replace: true })
    } catch (reason) {
      setLogoutError(reason instanceof Error ? reason.message : messages.logoutFailure)
    } finally {
      setLoggingOut(false)
    }
  }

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
        {accessToken ? (
          <button
            className={`${linkStyle} disabled:cursor-not-allowed disabled:opacity-60`}
            disabled={loggingOut}
            onClick={() => void handleLogout()}
            type="button"
          >
            {loggingOut ? messages.authProcessing : messages.logout}
          </button>
        ) : (
          <NavLink to="/login" className={linkStyle}>
            {messages.login}
          </NavLink>
        )}
      </nav>
      {logoutError && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {logoutError}
        </p>
      )}
      <main className="py-12 sm:py-20">
        <Outlet />
      </main>
      {/* key: remount on login/logout so a previous transcript never leaks across accounts */}
      <ChatWidget key={accessToken ?? 'guest'} />
    </div>
  )
}
