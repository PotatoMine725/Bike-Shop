import { QueryClientContext } from '@tanstack/react-query'
import { useContext, useState, useSyncExternalStore } from 'react'
import { Outlet, useNavigate } from 'react-router-dom'

import { logout } from '@/features/auth/api'
import { clearAccessToken, getAccessToken, subscribeToAuthChanges } from '@/features/auth/session'
import { ChatWidget } from '@/features/chat'
import { clearStoredChatSession } from '@/features/chat/session'
import { StoreFooter } from '@/layouts/StoreFooter'
import { StoreHeader } from '@/layouts/StoreHeader'
import { messages } from '@/lib/messages'

export function StoreLayout() {
  const navigate = useNavigate()
  const queryClient = useContext(QueryClientContext)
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
      queryClient?.removeQueries({ queryKey: ['account'] })
      navigate('/login', { replace: true })
    } catch (reason) {
      setLogoutError(reason instanceof Error ? reason.message : messages.logoutFailure)
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-white text-neutral-900">
      <StoreHeader accessToken={accessToken} loggingOut={loggingOut} onLogout={handleLogout} />

      {logoutError && (
        <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-8">
          <p role="alert" className="rounded-md bg-red-50 px-4 py-2 text-sm text-red-700">
            {logoutError}
          </p>
        </div>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-8 sm:py-16">
        <Outlet />
      </main>

      <StoreFooter />

      {/* key: remount on login/logout so a previous transcript never leaks across accounts */}
      <ChatWidget key={accessToken ?? 'guest'} />
    </div>
  )
}
