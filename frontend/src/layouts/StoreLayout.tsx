import { QueryClientContext } from '@tanstack/react-query'
import { useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'

import { isMockApiEnabled } from '@/api/dataMode'
import { fetchAccountProfile } from '@/features/account/accountApi'
import { logout } from '@/features/auth/api'
import { clearAccessToken, getAccessToken, subscribeToAuthChanges } from '@/features/auth/session'
import { ChatWidget } from '@/features/chat'
import { clearStoredChatSession } from '@/features/chat/session'
import { StoreFooter } from '@/layouts/StoreFooter'
import { StoreHeader } from '@/layouts/StoreHeader'
import { messages } from '@/lib/messages'
import { useAuthStore } from '@/stores/authStore'

export function StoreLayout() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const queryClient = useContext(QueryClientContext)
  const accessToken = useSyncExternalStore(subscribeToAuthChanges, getAccessToken, () => null)
  const user = useAuthStore((state) => state.user)
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const [showScrollTop, setShowScrollTop] = useState(false)

  useEffect(() => {
    if (!queryClient || !accessToken || user || isMockApiEnabled()) return
    const controller = new AbortController()
    void fetchAccountProfile(controller.signal)
      .then((profile) => {
        if (!controller.signal.aborted) {
          useAuthStore.getState().setUser(profile)
        }
      })
      .catch(() => {
        // 401 is handled by apiClient interceptor; ignore transient hydration failures
      })
    return () => {
      controller.abort()
    }
  }, [queryClient, accessToken, user])

  useEffect(() => {
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    }
  }, [pathname])

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 360)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  async function handleLogout() {
    if (!accessToken) return
    setLoggingOut(true)
    setLogoutError('')
    try {
      await logout(accessToken)
      clearAccessToken()
      useAuthStore.getState().clearSession()
      clearStoredChatSession()
      queryClient?.removeQueries({ queryKey: ['account'] })
      queryClient?.removeQueries({ queryKey: ['cart'] })
      queryClient?.removeQueries({ queryKey: ['orders'] })
      queryClient?.removeQueries({ queryKey: ['checkout'] })
      navigate('/login', { replace: true })
    } catch (reason) {
      setLogoutError(reason instanceof Error ? reason.message : messages.logoutFailure)
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div
      data-storefront=""
      className="flex min-h-screen flex-col overflow-x-clip bg-white text-neutral-900"
    >
      <StoreHeader accessToken={accessToken} loggingOut={loggingOut} onLogout={handleLogout} />

      {logoutError && (
        <div className="pointer-events-none fixed top-20 right-4 left-4 z-50 flex justify-end sm:left-auto">
          <div
            role="alert"
            className="toast-enter pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-red-500/35 bg-neutral-950/95 px-4 py-3 text-sm text-neutral-100 shadow-2xl backdrop-blur-md"
          >
            <svg
              className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M12 8v4m0 4h.01" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className="flex-1 leading-relaxed">{logoutError}</p>
            <button
              type="button"
              onClick={() => setLogoutError('')}
              aria-label={messages.dismissNotification}
              className="rounded-md p-1 text-neutral-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto min-h-[calc(100dvh-7rem)] w-full max-w-6xl flex-1 px-4 py-10 sm:px-8 sm:py-16">
        <Outlet />
      </main>

      <StoreFooter />

      {showScrollTop && (
        <button
          type="button"
          aria-label={messages.scrollToTop}
          title={messages.scrollToTop}
          onClick={() => window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })}
          className="fab-enter fixed right-5 bottom-[calc(4.75rem+var(--mobile-fab-offset,0px))] z-40 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-neutral-950/90 text-white shadow-lg backdrop-blur-md transition-all hover:scale-105 hover:border-orange-500 hover:bg-orange-500 active:scale-95 sm:bottom-[calc(5.25rem+var(--mobile-fab-offset,0px))] sm:h-12 sm:w-12 lg:bottom-22"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      )}

      {/* key: remount on login/logout so a previous transcript never leaks across accounts */}
      <ChatWidget key={accessToken ?? 'guest'} />
    </div>
  )
}
