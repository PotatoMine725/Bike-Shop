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
import { useCartStore } from '@/stores/cartStore'

export function StoreLayout() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const queryClient = useContext(QueryClientContext)
  const accessToken = useSyncExternalStore(subscribeToAuthChanges, getAccessToken, () => null)
  const user = useAuthStore((state) => state.user)
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const [showScrollTop, setShowScrollTop] = useState(false)
  const [scrollProgress, setScrollProgress] = useState(0)
  const [scrollArrowFly, setScrollArrowFly] = useState(false)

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
      const y = window.scrollY
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      setShowScrollTop(y > 360)
      setScrollProgress(Math.min(1, Math.max(0, y / maxScroll)))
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
      useCartStore.getState().clearMergeAdjustments()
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

      <button
        type="button"
        aria-label={messages.scrollToTop}
        title={messages.scrollToTop}
        aria-hidden={!showScrollTop}
        tabIndex={showScrollTop ? 0 : -1}
        style={{ '--scroll-p': scrollProgress.toFixed(3) } as React.CSSProperties}
        onClick={() => {
          setScrollArrowFly(false)
          requestAnimationFrame(() => setScrollArrowFly(true))
          window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })
          window.setTimeout(() => setScrollArrowFly(false), 680)
        }}
        className={`scroll-top-fab fixed right-5 bottom-[calc(4.75rem+var(--mobile-fab-offset,0px))] z-40 grid h-11 w-11 place-items-center overflow-hidden rounded-full bg-neutral-950/90 text-white shadow-lg backdrop-blur-md hover:bg-neutral-900 sm:bottom-[calc(5.25rem+var(--mobile-fab-offset,0px))] sm:h-12 sm:w-12 lg:bottom-22${showScrollTop ? '' : ' is-hidden'}${scrollArrowFly ? ' is-fly' : ''}`}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 44 44"
          className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
        >
          <circle
            cx="22"
            cy="22"
            r="19.5"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeWidth="2.5"
          />
          <circle
            cx="22"
            cy="22"
            r="19.5"
            fill="none"
            stroke="#f97316"
            strokeWidth="2.5"
            strokeLinecap="round"
            className="scroll-ring-progress"
          />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 18 18"
          className="scroll-top-arrow h-[18px] w-[18px]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 14.5V4M4.5 8 9 3.5 13.5 8" />
        </svg>
      </button>

      {/* key: remount on login/logout so a previous transcript never leaks across accounts */}
      <ChatWidget key={accessToken ?? 'guest'} />
    </div>
  )
}
