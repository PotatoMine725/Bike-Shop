import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'

import { messages } from '@/lib/messages'

interface StoreHeaderProps {
  accessToken: string | null
  loggingOut: boolean
  onLogout: () => Promise<void>
}

const desktopLinkClass =
  'inline-flex h-16 items-center border-b-2 border-transparent px-1 text-sm font-semibold tracking-wide text-neutral-200 uppercase transition-colors hover:text-orange-400 aria-[current=page]:border-orange-500 aria-[current=page]:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:h-20'

const mobileLinkClass =
  'block rounded-md px-3 py-2.5 text-sm font-semibold tracking-wide text-neutral-100 uppercase transition-colors hover:bg-white/10 hover:text-orange-400 aria-[current=page]:bg-white/10 aria-[current=page]:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500'

function BrandMark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        aria-hidden="true"
        viewBox="0 0 40 26"
        className="h-6 w-9 shrink-0 text-orange-500"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="8" cy="18" r="6.5" />
        <circle cx="32" cy="18" r="6.5" />
        <path d="M8 18 16 8h12L20 18H8Zm12 0L14 4m-3 0h6m15 14L26 2h5" />
      </svg>
      <span className="flex flex-col leading-none">
        <span className="text-lg font-black tracking-wider text-white uppercase italic sm:text-xl">
          {messages.appName}
        </span>
        <span className="mt-0.5 h-0.5 w-full bg-orange-500" aria-hidden="true" />
      </span>
    </span>
  )
}

export function StoreHeader({ accessToken, loggingOut, onLogout }: StoreHeaderProps) {
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [prevPathname, setPrevPathname] = useState(pathname)
  const toggleButtonRef = useRef<HTMLButtonElement>(null)

  if (prevPathname !== pathname) {
    setPrevPathname(pathname)
    if (menuOpen) {
      setMenuOpen(false)
    }
  }

  useEffect(() => {
    if (!menuOpen) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        toggleButtonRef.current?.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [menuOpen])

  function handleToggleMenu() {
    setMenuOpen((current) => !current)
  }

  function closeMenu() {
    setMenuOpen(false)
  }

  async function handleMobileLogout() {
    closeMenu()
    await onLogout()
  }

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-neutral-950 text-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:h-20 sm:px-8">
        <Link
          to="/"
          aria-label={messages.appName}
          className="shrink-0 rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-500"
        >
          <BrandMark />
        </Link>

        <nav aria-label={messages.mainNavigation} className="hidden items-center gap-6 md:flex">
          <NavLink to="/" end className={desktopLinkClass}>
            {messages.home}
          </NavLink>
          <NavLink to="/products" className={desktopLinkClass}>
            {messages.products}
          </NavLink>
          <NavLink to="/cart" className={desktopLinkClass}>
            {messages.cart}
          </NavLink>
          {accessToken ? (
            <button
              className={`${desktopLinkClass} cursor-pointer disabled:cursor-not-allowed disabled:opacity-60`}
              disabled={loggingOut}
              onClick={() => void onLogout()}
              type="button"
            >
              {loggingOut ? messages.authProcessing : messages.logout}
            </button>
          ) : (
            <NavLink to="/login" className={desktopLinkClass}>
              {messages.login}
            </NavLink>
          )}
        </nav>

        <button
          ref={toggleButtonRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-store-menu"
          aria-label={menuOpen ? messages.closeMenu : messages.openMenu}
          onClick={handleToggleMenu}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-white/15 text-neutral-100 transition-colors hover:border-orange-500 hover:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 md:hidden"
        >
          {menuOpen ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          )}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="mobile-store-menu"
          aria-label={messages.mobileNavigation}
          data-testid="mobile-menu-panel"
          className="border-t border-white/10 bg-neutral-900 px-4 py-3 md:hidden"
        >
          <ul className="space-y-1">
            <li>
              <NavLink to="/" end onClick={closeMenu} className={mobileLinkClass}>
                {messages.home}
              </NavLink>
            </li>
            <li>
              <NavLink to="/products" onClick={closeMenu} className={mobileLinkClass}>
                {messages.products}
              </NavLink>
            </li>
            <li>
              <NavLink to="/cart" onClick={closeMenu} className={mobileLinkClass}>
                {messages.cart}
              </NavLink>
            </li>
            <li>
              {accessToken ? (
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => void handleMobileLogout()}
                  className={`${mobileLinkClass} w-full cursor-pointer text-left disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  {loggingOut ? messages.authProcessing : messages.logout}
                </button>
              ) : (
                <NavLink to="/login" onClick={closeMenu} className={mobileLinkClass}>
                  {messages.login}
                </NavLink>
              )}
            </li>
          </ul>
        </nav>
      )}
    </header>
  )
}
