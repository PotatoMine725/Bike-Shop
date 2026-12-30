import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query'
import {
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { flushSync } from 'react-dom'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'

import { isMockApiEnabled } from '@/api/dataMode'
import { BrandLogo } from '@/components/BrandLogo'
import { syncGuestCartAndFetchServerCart } from '@/features/cart/cartData'
import { messages } from '@/lib/messages'
import { useAuthStore } from '@/stores/authStore'
import { useCartStore } from '@/stores/cartStore'
import { useThemeStore } from '@/stores/themeStore'

const FALLBACK_QUERY_CLIENT = new QueryClient()

interface StoreHeaderProps {
  accessToken: string | null
  loggingOut: boolean
  onLogout: () => Promise<void>
}

const desktopLinkClass =
  'nav-underline-slide inline-flex h-[72px] items-center gap-1 border-b-2 border-transparent px-1 text-xs font-bold tracking-wider text-neutral-200 uppercase transition-colors hover:text-orange-400 aria-[current=page]:border-orange-500 aria-[current=page]:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500'

const BIKE_CATEGORY_LINKS = [
  { to: '/products?category=xe-dap', label: messages.headerBikesAll },
  { to: '/products?category=road', label: messages.headerBikesRoad },
  { to: '/products?category=mtb', label: messages.headerBikesMtb },
  { to: '/products?category=touring', label: messages.headerBikesTouring },
  { to: '/products?category=hybrid', label: messages.headerBikesHybrid },
] as const

const mobileLinkClass =
  'flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-semibold tracking-wide text-neutral-100 uppercase transition-colors hover:bg-white/10 hover:text-orange-400 aria-[current=page]:bg-white/10 aria-[current=page]:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500'

function BrandMark() {
  return <BrandLogo />
}

function getUserInitials(name?: string | null): string {
  if (!name) return 'TV'
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  }
  return parts[0].slice(0, 2).toUpperCase()
}

export function StoreHeader({ accessToken, loggingOut, onLogout }: StoreHeaderProps) {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [prevPathname, setPrevPathname] = useState(pathname)
  const [quickQuery, setQuickQuery] = useState('')
  const [scrollProgress, setScrollProgress] = useState(0)
  const toggleButtonRef = useRef<HTMLButtonElement>(null)
  const accountMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const updateProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight
      if (scrollable <= 0) {
        setScrollProgress(0)
        return
      }
      setScrollProgress(Math.min(1, Math.max(0, window.scrollY / scrollable)))
    }
    updateProgress()
    window.addEventListener('scroll', updateProgress, { passive: true })
    window.addEventListener('resize', updateProgress, { passive: true })
    return () => {
      window.removeEventListener('scroll', updateProgress)
      window.removeEventListener('resize', updateProgress)
    }
  }, [pathname])

  const activeCategory = pathname === '/products' ? new URLSearchParams(search).get('category') : null
  const isBikeCategoryActive = Boolean(
    activeCategory && ['xe-dap', 'road', 'mtb', 'touring', 'hybrid'].includes(activeCategory),
  )
  const isAccessoriesActive = activeCategory === 'phu-kien'

  const contextClient = useContext(QueryClientContext)
  const user = useAuthStore((state) => state.user)
  const theme = useThemeStore((state) => state.theme)
  const toggleTheme = useThemeStore((state) => state.toggleTheme)

  const handleThemeToggle = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> }
    }

    if (prefersReducedMotion || typeof doc.startViewTransition !== 'function') {
      toggleTheme()
      return
    }

    const rect = event.currentTarget.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    )

    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        toggleTheme()
      })
    })

    void transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxRadius}px at ${x}px ${y}px)`],
        },
        {
          duration: 540,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      )
    })
  }
  const guestCartCount = useCartStore((state) =>
    state.items.reduce((sum, item) => sum + item.quantity, 0),
  )
  const useServerCart = Boolean(contextClient && accessToken && !isMockApiEnabled())
  const serverCartQuery = useQuery(
    {
      queryKey: ['cart', accessToken ?? 'guest'],
      queryFn: ({ signal }) => syncGuestCartAndFetchServerCart(signal),
      enabled: useServerCart,
      staleTime: 30_000,
    },
    contextClient ?? FALLBACK_QUERY_CLIENT,
  )
  const cartCount = useServerCart
    ? (serverCartQuery.data?.total_quantity ?? guestCartCount)
    : guestCartCount

  if (prevPathname !== pathname) {
    setPrevPathname(pathname)
    if (menuOpen) setMenuOpen(false)
    if (accountMenuOpen) setAccountMenuOpen(false)
  }

  useEffect(() => {
    if (!menuOpen && !accountMenuOpen) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (menuOpen) {
          setMenuOpen(false)
          toggleButtonRef.current?.focus()
        }
        if (accountMenuOpen) {
          setAccountMenuOpen(false)
        }
      }
    }

    function handleClickOutside(event: MouseEvent) {
      if (
        accountMenuOpen &&
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [menuOpen, accountMenuOpen])

  function handleToggleMenu() {
    setMenuOpen((current) => !current)
  }

  function closeMenu() {
    setMenuOpen(false)
  }

  function handleQuickSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = quickQuery.trim()
    closeMenu()
    navigate(trimmed ? `/products?q=${encodeURIComponent(trimmed)}` : '/products')
  }

  async function handleMobileLogout() {
    closeMenu()
    await onLogout()
  }

  const displayName = [user?.last_name, user?.first_name].filter(Boolean).join(' ') || user?.username
  const avatarInitials = getUserInitials(displayName)
  const telHref = `tel:${messages.footerHotline.replace(/\s+/g, '')}`

  return (
    <>
      {/* Non-sticky top utility bar (scrolls away naturally to save vertical space) */}
      <div
        data-store-topbar=""
        className="hidden border-b border-white/10 bg-neutral-900 text-xs text-neutral-200 sm:block"
      >
        <div className="mx-auto flex h-9 max-w-6xl items-center justify-between gap-4 px-4 sm:px-8">
          <p className="flex items-center gap-2 font-medium text-neutral-200">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-orange-500" />
            <span>{messages.headerTopShipping}</span>
          </p>
          <div className="flex items-center gap-5 text-neutral-200">
            <a
              href={telHref}
              className="inline-flex items-center gap-1.5 font-semibold tabular-nums transition-colors hover:text-orange-400"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-3.5 w-3.5 text-orange-400"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92Z" />
              </svg>
              <span>{messages.footerHotline}</span>
            </a>
            <span className="inline-flex items-center gap-1.5 text-neutral-300">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-3.5 w-3.5 text-neutral-400"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 6v6l4 2" />
              </svg>
              <span>{messages.footerHours}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Sticky main navigation header */}
      <header
        data-store-header=""
        className="sticky top-0 z-40 border-b border-white/10 bg-neutral-950/95 text-white backdrop-blur-md"
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:h-[72px] sm:gap-4 sm:px-8">
          {/* Left: Logo (Home link) + Main Nav */}
          <div className="flex items-center gap-7">
            <NavLink
              to="/"
              end
              aria-label={messages.home}
              onClick={() => {
                if (pathname === '/') {
                  window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })
                }
              }}
              className="shrink-0 rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-500"
            >
              <BrandMark />
            </NavLink>

            <nav aria-label={messages.mainNavigation} className="hidden items-center gap-6 md:flex">
              <NavLink
                to="/products"
                className={({ isActive }) =>
                  `nav-underline-slide inline-flex h-[72px] items-center gap-1 border-b-2 px-1 text-xs font-bold tracking-wider uppercase transition-colors hover:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                    isActive && !isBikeCategoryActive && !isAccessoriesActive
                      ? 'border-orange-500 text-orange-400'
                      : 'border-transparent text-neutral-200'
                  }`
                }
              >
                {messages.products}
              </NavLink>

              <div className="group relative">
                <Link
                  to="/products?category=xe-dap"
                  className={`${desktopLinkClass} ${
                    isBikeCategoryActive ? 'border-orange-500 text-orange-400' : ''
                  }`}
                >
                  <span>{messages.footerBikes}</span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-3.5 w-3.5 text-neutral-400 transition-transform duration-150 group-hover:rotate-180 group-hover:text-orange-400"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </Link>

                <div className="pointer-events-none absolute top-full left-0 z-50 w-52 translate-y-1.5 pt-1 opacity-0 transition-all duration-200 ease-out group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100">
                  <div className="overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900 p-1.5 shadow-xl shadow-black/40">
                    {BIKE_CATEGORY_LINKS.map((item) => (
                      <Link
                        key={item.to}
                        to={item.to}
                        className="block rounded-xl px-3.5 py-2 text-xs font-bold tracking-wide text-neutral-200 transition-colors hover:bg-white/10 hover:text-orange-400"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>

              <Link
                to="/products?category=phu-kien"
                className={`${desktopLinkClass} ${
                  isAccessoriesActive ? 'border-orange-500 text-orange-400' : ''
                }`}
              >
                {messages.footerAccessories}
              </Link>
            </nav>
          </div>

          {/* Center-Right: Wide Search Input */}
          <form onSubmit={handleQuickSearch} className="relative hidden flex-1 max-w-xs lg:block xl:max-w-[320px]">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-300"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="search"
              aria-label={messages.headerQuickSearchLabel}
              value={quickQuery}
              onChange={(event) => setQuickQuery(event.target.value)}
              placeholder={messages.headerQuickSearchPlaceholder}
              className="w-full rounded-full border border-white/25 bg-white/10 py-2 pr-4 pl-10 text-xs font-medium text-white placeholder:text-neutral-300 transition-colors hover:border-white/40 focus:border-orange-500 focus:bg-neutral-900 focus:outline-none"
            />
          </form>

          {/* Right Utility Cluster: Theme Toggle + Cart + Account/Login + Mobile Menu */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3.5">
            {/* Light / Default theme toggle */}
            <button
              type="button"
              onClick={handleThemeToggle}
              aria-pressed={theme === 'light'}
              aria-label={
                theme === 'light' ? messages.themeSwitchToDefault : messages.themeSwitchToLight
              }
              title={
                theme === 'light' ? messages.themeSwitchToDefault : messages.themeSwitchToLight
              }
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/5 text-neutral-100 transition-all hover:border-orange-500 hover:text-orange-400 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:h-11 sm:w-11"
            >
              {theme === 'light' ? (
                <svg
                  key="moon"
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="theme-icon-pop h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                </svg>
              ) : (
                <svg
                  key="sun"
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="theme-icon-pop h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
              )}
            </button>

            {/* Cart icon button with count badge */}
            <NavLink
              to="/cart"
              aria-label={messages.cart}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-neutral-100 transition-colors hover:border-orange-500 hover:text-orange-400 aria-[current=page]:border-orange-500 aria-[current=page]:bg-orange-500/15 aria-[current=page]:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:h-11 sm:w-11"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="8" cy="21" r="1" />
                <circle cx="19" cy="21" r="1" />
                <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
              </svg>
              {cartCount > 0 && (
                <span
                  key={cartCount}
                  aria-hidden="true"
                  className="cart-badge-bump absolute -top-1.5 -right-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-black tabular-nums text-white ring-2 ring-neutral-950"
                >
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </NavLink>

            <span aria-hidden="true" className="hidden h-5 w-px bg-white/15 sm:block" />

            {/* Auth controls */}
            {accessToken ? (
              <div ref={accountMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  aria-label={messages.headerAccountNav}
                  onClick={() => setAccountMenuOpen((open) => !open)}
                  className="inline-flex h-10 items-center gap-1 rounded-full border border-white/15 bg-white/5 py-1 pr-2 pl-1 transition-colors hover:border-orange-500/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:h-11 sm:gap-1.5 sm:pr-2.5"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-orange-500 text-xs font-black text-white sm:h-8 sm:w-8">
                    {avatarInitials}
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className={`h-3.5 w-3.5 text-neutral-300 transition-transform duration-150 ${
                      accountMenuOpen ? 'rotate-180 text-orange-400' : ''
                    }`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                <div
                  role="menu"
                  className={
                    accountMenuOpen
                      ? 'dropdown-panel-enter absolute top-12 right-0 z-50 w-52 overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-900 p-1.5 shadow-xl shadow-black/40'
                      : 'sr-only'
                  }
                >
                  <Link
                    to="/account"
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block rounded-xl px-3.5 py-2.5 text-xs font-bold tracking-wide text-neutral-100 uppercase transition-colors hover:bg-white/10 hover:text-orange-400"
                  >
                    {messages.account}
                  </Link>
                  <Link
                    to="/account/orders"
                    role="menuitem"
                    onClick={() => setAccountMenuOpen(false)}
                    className="block rounded-xl px-3.5 py-2.5 text-xs font-bold tracking-wide text-neutral-100 uppercase transition-colors hover:bg-white/10 hover:text-orange-400"
                  >
                    {messages.orders}
                  </Link>
                  <div className="my-1 border-t border-white/10" role="separator" />
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={() => {
                      setAccountMenuOpen(false)
                      void onLogout()
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-xs font-bold tracking-wide text-red-400 uppercase transition-colors hover:bg-red-500/10 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="h-3.5 w-3.5 shrink-0"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" x2="9" y1="12" y2="12" />
                    </svg>
                    <span>{loggingOut ? messages.authProcessing : messages.logout}</span>
                  </button>
                </div>
              </div>
            ) : (
              <NavLink
                to="/login"
                aria-label={messages.login}
                className="inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-xl border border-orange-500/80 bg-orange-500/10 px-2 text-xs font-bold tracking-wider text-orange-400 uppercase transition-colors hover:bg-orange-500 hover:text-white aria-[current=page]:bg-orange-500 aria-[current=page]:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:h-11 sm:min-w-11 sm:px-2.5 md:px-4"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-4 w-4 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <span className="hidden md:inline">{messages.login}</span>
              </NavLink>
            )}

            {/* Mobile menu toggle */}
            <button
              ref={toggleButtonRef}
              type="button"
              aria-expanded={menuOpen}
              aria-controls="mobile-store-menu"
              aria-label={menuOpen ? messages.closeMenu : messages.openMenu}
              onClick={handleToggleMenu}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 text-neutral-100 transition-colors hover:border-orange-500 hover:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:h-11 sm:w-11 md:hidden"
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
        </div>

        {/* Mobile overlay menu (floats over page with backdrop instead of pushing content down) */}
        {menuOpen && (
          <>
            <div
              aria-hidden="true"
              onClick={closeMenu}
              className="chat-backdrop-enter fixed inset-0 top-16 z-40 bg-black/60 backdrop-blur-xs md:hidden"
            />
            <nav
              id="mobile-store-menu"
              aria-label={messages.mobileNavigation}
              data-testid="mobile-menu-panel"
              className="mobile-drawer-enter absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/10 bg-neutral-900 px-4 py-4 shadow-2xl shadow-black/50 md:hidden"
            >
            <form onSubmit={handleQuickSearch} className="mb-3">
              <input
                type="search"
                aria-label={messages.headerQuickSearchLabel}
                value={quickQuery}
                onChange={(event) => setQuickQuery(event.target.value)}
                placeholder={messages.headerQuickSearchPlaceholder}
                className="w-full rounded-xl border border-white/20 bg-neutral-950 px-3.5 py-2.5 text-base text-white placeholder:text-neutral-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 focus:outline-none sm:text-sm"
              />
            </form>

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
                <Link to="/products?category=xe-dap" onClick={closeMenu} className={mobileLinkClass}>
                  {messages.footerBikes}
                </Link>
                <div className="mt-1 mb-2 flex flex-wrap gap-1.5 pl-3">
                  {BIKE_CATEGORY_LINKS.slice(1).map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      onClick={closeMenu}
                      className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-neutral-300 transition-colors hover:border-orange-500 hover:text-orange-400"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </li>
              <li>
                <Link
                  to="/products?category=phu-kien"
                  onClick={closeMenu}
                  className={mobileLinkClass}
                >
                  {messages.footerAccessories}
                </Link>
              </li>
              <li>
                <Link to="/compare" onClick={closeMenu} className={mobileLinkClass}>
                  {messages.catalogCompareCta}
                </Link>
              </li>
              <li>
                <NavLink to="/cart" onClick={closeMenu} className={mobileLinkClass}>
                  <span>{messages.cart}</span>
                  {cartCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="rounded-full bg-orange-500 px-2 py-0.5 text-xs font-black tabular-nums text-white"
                    >
                      {cartCount > 99 ? '99+' : cartCount}
                    </span>
                  )}
                </NavLink>
              </li>
              {accessToken && (
                <>
                  <li>
                    <NavLink to="/account" onClick={closeMenu} className={mobileLinkClass}>
                      {messages.account}
                    </NavLink>
                  </li>
                  <li>
                    <NavLink to="/account/orders" onClick={closeMenu} className={mobileLinkClass}>
                      {messages.orders}
                    </NavLink>
                  </li>
                </>
              )}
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

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs text-neutral-300">
              <a
                href={telHref}
                className="inline-flex min-h-10 items-center gap-1.5 font-bold tabular-nums text-orange-400"
              >
                <span>{messages.footerHotline}</span>
              </a>
              <span className="text-neutral-400">{messages.footerHours}</span>
            </div>
          </nav>
          </>
        )}
        {/* Scroll-driven reading progress bar along bottom edge of sticky header */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] overflow-hidden bg-transparent"
        >
          <div
            className="h-full w-full origin-left bg-orange-500 transition-transform duration-75 ease-out"
            style={{ transform: `scaleX(${scrollProgress})` }}
          />
        </div>
      </header>
    </>
  )
}
