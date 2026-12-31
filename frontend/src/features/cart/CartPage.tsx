import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { MAX_CART_LINE_QUANTITY, type CartLineStatus } from '@/features/cart/cartData'
import { useCart } from '@/features/cart/useCart'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'
import { formatProductImageUrl } from '@/lib/productImage'

const FREE_SHIPPING_THRESHOLD = 5_000_000

const HERO_BACKDROP_IMAGE =
  'https://images.unsplash.com/photo-1471506480208-91b3a4cc78be?auto=format&fit=crop&w=1600&q=85'

const EMPTY_CATEGORY_SHORTCUTS = [
  {
    slug: 'road',
    name: 'Xe đạp Road',
    image:
      'https://images.unsplash.com/photo-1789145349184-bb9032f6caa9?auto=format&fit=crop&w=600&q=80',
  },
  {
    slug: 'mtb',
    name: 'Xe đạp MTB',
    image:
      'https://images.unsplash.com/photo-1657124148766-b467e259eda6?auto=format&fit=crop&w=600&q=80',
  },
  {
    slug: 'touring',
    name: 'Xe đạp Touring',
    image:
      'https://images.unsplash.com/photo-1666477934090-63f55266b21c?auto=format&fit=crop&w=600&q=80',
  },
] as const

function statusBadge(status: CartLineStatus): { label: string; className: string } | null {
  if (status === 'insufficient_stock') {
    return { label: messages.cartStatusInsufficient, className: 'bg-amber-100 text-amber-800' }
  }
  if (status === 'out_of_stock') {
    return { label: messages.cartStatusOutOfStock, className: 'bg-red-100 text-red-700' }
  }
  if (status === 'unavailable') {
    return { label: messages.cartStatusUnavailable, className: 'bg-neutral-200 text-neutral-700' }
  }
  return null
}

function BikeThumbPlaceholder() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 130"
      className="h-14 w-20 text-neutral-300"
      fill="none"
      stroke="currentColor"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="52" cy="92" r="30" />
      <circle cx="168" cy="92" r="30" />
      <path d="M52 92 94 42h56l-44 50H52Zm54 0L84 26m-14 0h28m70 66-26-72h22" />
    </svg>
  )
}

export function CartPage() {
  const navigate = useNavigate()
  const state = useCart()
  const { cart } = state
  const [showStickyCheckout, setShowStickyCheckout] = useState(false)
  const summaryRef = useRef<HTMLElement>(null)

  const hasInvalidLines = cart.items.some((item) => item.status !== 'ok')
  const canCheckout = cart.items.length > 0 && !hasInvalidLines && !state.isMutating

  useEffect(() => {
    const node = summaryRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        setShowStickyCheckout(!entry.isIntersecting && entry.boundingClientRect.top > 0)
      },
      { threshold: 0.1 },
    )
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [state.status, cart.items.length])

  useEffect(() => {
    const active = state.status === 'success' && cart.items.length > 0 && showStickyCheckout
    document.documentElement.style.setProperty('--mobile-fab-offset', active ? '4.75rem' : '0px')
    return () => {
      document.documentElement.style.removeProperty('--mobile-fab-offset')
    }
  }, [state.status, cart.items.length, showStickyCheckout])

  const freeShipRemaining = Math.max(0, FREE_SHIPPING_THRESHOLD - cart.subtotal)
  const freeShipProgress = Math.min(100, Math.round((cart.subtotal / FREE_SHIPPING_THRESHOLD) * 100))

  return (
    <div className="space-y-8">
      {/* Full-bleed dark editorial cart header */}
      <section data-store-banner="" className="relative right-1/2 left-1/2 -mt-10 -mr-[50vw] -ml-[50vw] w-screen overflow-hidden bg-neutral-950 text-white sm:-mt-16">
        <img
          src={HERO_BACKDROP_IMAGE}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-20"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-950/90 to-neutral-950/55"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 h-1 w-full bg-gradient-to-r from-orange-500 via-orange-500/60 to-transparent"
        />

        <div className="relative mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-12">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
                {messages.cart}
              </h1>
              {state.status === 'success' && cart.total_quantity > 0 && (
                <span className="rounded-full bg-orange-500 px-3 py-0.5 text-xs font-black tabular-nums text-white">
                  {cart.total_quantity}
                </span>
              )}
            </div>
            <p className="mt-2 max-w-xl text-sm text-neutral-300">{messages.cartSubtitle}</p>
          </div>

          {/* 3-step checkout progress indicator */}
          <ol className="flex items-center gap-1.5 text-xs font-bold sm:gap-3" aria-hidden="true">
            <li className="flex items-center gap-1.5 text-white sm:gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-500 text-[11px] font-black text-white">
                1
              </span>
              <span className="whitespace-nowrap">{messages.cartStepCart}</span>
            </li>
            <li className="h-px w-4 bg-white/20 sm:w-6" />
            <li className="flex items-center gap-1.5 text-neutral-400 sm:gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/20 text-[11px]">
                2
              </span>
              <span className="whitespace-nowrap">{messages.cartStepCheckout}</span>
            </li>
            <li className="h-px w-4 bg-white/20 sm:w-6" />
            <li className="flex items-center gap-1.5 text-neutral-400 sm:gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/20 text-[11px]">
                3
              </span>
              <span className="whitespace-nowrap">{messages.cartStepDone}</span>
            </li>
          </ol>
        </div>
      </section>

      {state.adjustments.length > 0 && (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-medium text-amber-900"
        >
          {messages.cartAdjustmentsNotice}
        </div>
      )}

      {state.status === 'loading' && (
        <div className="space-y-4">
          <p role="status" className="text-sm font-medium text-neutral-600">
            {messages.cartLoading}
          </p>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12" aria-hidden="true">
            <div className="space-y-4 lg:col-span-8">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="h-32 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-100"
                />
              ))}
            </div>
            <div className="h-72 animate-pulse rounded-2xl bg-neutral-200 lg:col-span-4" />
          </div>
        </div>
      )}

      {state.status === 'auth_required' && (
        <div className="mx-auto max-w-xl rounded-2xl border border-neutral-200 bg-white p-10 text-center shadow-xs">
          <p className="text-base font-bold text-neutral-900">{messages.cartAuthRequired}</p>
          <Link
            to="/login"
            className="mt-6 inline-flex rounded-lg bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
          >
            {messages.login}
          </Link>
        </div>
      )}

      {state.status === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
        >
          <p className="text-sm font-medium">{state.errorMessage ?? messages.cartLoadError}</p>
          <button
            type="button"
            onClick={state.retry}
            className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
          >
            {messages.retry}
          </button>
        </div>
      )}

      {state.status === 'success' && state.errorMessage && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {state.errorMessage}
        </p>
      )}

      {/* Focused Empty State with Quick Category Shortcuts */}
      {state.status === 'success' && cart.items.length === 0 && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-neutral-200/90 bg-white px-6 py-14 text-center shadow-xs">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-950 text-orange-400">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-8 w-8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="8" cy="21" r="1" />
                <circle cx="19" cy="21" r="1" />
                <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
              </svg>
            </div>
            <p className="mt-5 text-xl font-black tracking-tight text-neutral-950">
              {messages.cartEmpty}
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-neutral-600">
              {messages.cartEmptyHint}
            </p>
            <Link
              to="/products"
              className="mt-7 inline-flex items-center gap-2 rounded-lg bg-orange-500 px-7 py-3.5 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
            >
              {messages.continueShopping}
            </Link>
          </div>

          <div className="space-y-4">
            <p className="text-sm font-bold text-neutral-700">{messages.cartEmptyQuickTitle}</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {EMPTY_CATEGORY_SHORTCUTS.map((cat) => (
                <Link
                  key={cat.slug}
                  to={`/products?category=${cat.slug}`}
                  className="group relative flex h-36 items-end overflow-hidden rounded-2xl bg-neutral-950 p-5 text-white transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 motion-reduce:transition-none"
                >
                  <img
                    src={cat.image}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover opacity-55 transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-neutral-950/90 via-neutral-950/35 to-transparent"
                  />
                  <span className="relative text-base font-black tracking-tight uppercase italic">
                    {cat.name}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Active Cart Grid: Items + Sticky Order Summary */}
      {state.status === 'success' && cart.items.length > 0 && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <ul className="space-y-4 lg:col-span-8">
            {cart.items.map((item) => {
              const badge = statusBadge(item.status)
              const maxAllowed = Math.min(Math.max(item.stock, 0), MAX_CART_LINE_QUANTITY)
              const canIncrease =
                !state.isMutating && item.status === 'ok' && item.quantity < maxAllowed
              const canDecrease = !state.isMutating && item.quantity > 1
              const attrValues = Object.values(item.attributes).filter(Boolean)

              return (
                <li
                  key={item.id}
                  className={`flex flex-col gap-5 rounded-2xl border p-4 transition-colors sm:flex-row sm:items-center sm:justify-between sm:p-5 ${
                    item.status === 'ok'
                      ? 'border-neutral-200/90 bg-white hover:border-neutral-300'
                      : 'border-red-200 bg-red-50/40'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <Link
                      to={`/products/${item.product_slug}`}
                      className="flex h-24 w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-neutral-100 bg-white"
                    >
                      {item.image_url ? (
                        <img
                          src={formatProductImageUrl(item.image_url, {
                            aspectRatio: '4:3',
                            width: 320,
                          })}
                          alt={item.product_name}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <BikeThumbPlaceholder />
                      )}
                    </Link>

                    <div className="min-w-0 space-y-1.5">
                      <Link
                        to={`/products/${item.product_slug}`}
                        className="block text-base leading-snug font-extrabold text-neutral-950 transition-colors hover:text-orange-600"
                      >
                        {item.product_name}
                      </Link>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {attrValues.map((val) => (
                          <span
                            key={val}
                            className="rounded-md bg-neutral-100 px-2 py-0.5 font-semibold text-neutral-700"
                          >
                            {val}
                          </span>
                        ))}
                        <span className="font-mono text-neutral-400">{item.sku}</span>
                      </div>

                      <p className="text-sm font-bold tabular-nums text-orange-600">
                        {formatVnd(item.unit_price)}
                      </p>

                      {badge && (
                        <span
                          className={`inline-block rounded-md px-2.5 py-0.5 text-xs font-bold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-4 border-t border-neutral-100 pt-3 sm:flex-nowrap sm:justify-end sm:border-t-0 sm:pt-0">
                    <div className="inline-flex shrink-0 items-center rounded-lg border border-neutral-300 bg-neutral-50">
                      <button
                        type="button"
                        aria-label={`${messages.cartDecreaseQuantity} ${item.product_name}`}
                        disabled={!canDecrease}
                        onClick={() => state.updateQuantity(item.id, item.quantity - 1)}
                        className="flex h-10 w-10 items-center justify-center text-base font-bold text-neutral-700 transition-colors hover:text-orange-600 disabled:opacity-35"
                      >
                        −
                      </button>
                      <span className="min-w-9 text-center text-sm font-extrabold tabular-nums text-neutral-950">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`${messages.cartIncreaseQuantity} ${item.product_name}`}
                        disabled={!canIncrease}
                        onClick={() => state.updateQuantity(item.id, item.quantity + 1)}
                        className="flex h-10 w-10 items-center justify-center text-base font-bold text-neutral-700 transition-colors hover:text-orange-600 disabled:opacity-35"
                      >
                        +
                      </button>
                    </div>

                    <p className="w-28 shrink-0 text-right text-base font-black tabular-nums text-neutral-950">
                      {formatVnd(item.line_total)}
                    </p>

                    <button
                      type="button"
                      disabled={state.isMutating}
                      onClick={() => state.removeItem(item.id)}
                      className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold text-neutral-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                    >
                      {messages.removeItem}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>

          <aside
            ref={summaryRef}
            data-store-light-card=""
            className="space-y-5 rounded-2xl border border-neutral-800 bg-neutral-950 p-6 text-white shadow-lg lg:sticky lg:top-24 lg:col-span-4 lg:self-start"
          >
            <h2 className="text-lg font-black tracking-wide uppercase">
              {messages.cartSummaryTitle}
            </h2>

            {/* Free shipping threshold progress */}
            <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3.5">
              <p className="text-xs leading-relaxed font-medium text-neutral-200">
                {freeShipRemaining === 0 ? (
                  <span className="text-emerald-400">{messages.cartFreeShipUnlocked}</span>
                ) : (
                  <>
                    {messages.cartFreeShipRemainingPrefix}{' '}
                    <span className="font-bold tabular-nums text-orange-400">
                      {formatVnd(freeShipRemaining)}
                    </span>{' '}
                    {messages.cartFreeShipRemainingSuffix}
                  </>
                )}
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    freeShipRemaining === 0 ? 'bg-emerald-400' : 'bg-orange-500'
                  }`}
                  style={{ width: `${freeShipProgress}%` }}
                />
              </div>
            </div>

            <dl className="space-y-3 border-y border-white/10 py-4 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-neutral-400">{messages.cartTotalQuantity}</dt>
                <dd className="font-bold tabular-nums">{cart.total_quantity}</dd>
              </div>
              <div className="flex items-baseline justify-between">
                <dt className="text-neutral-400">{messages.cartSubtotal}</dt>
                <dd
                  data-testid="cart-subtotal"
                  className="text-2xl font-black tabular-nums text-orange-400"
                >
                  {formatVnd(cart.subtotal)}
                </dd>
              </div>
            </dl>

            <p className="text-xs leading-relaxed text-neutral-400">{messages.cartShippingNote}</p>

            {hasInvalidLines && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/15 px-3.5 py-2.5 text-xs font-medium text-red-200">
                {messages.cartResolveIssuesHint}
              </p>
            )}

            <button
              type="button"
              disabled={!canCheckout}
              onClick={() => navigate('/checkout')}
              className="cta-light-sweep w-full rounded-lg bg-orange-500 px-5 py-3.5 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-500"
            >
              {messages.proceedToCheckout}
            </button>

            <Link
              to="/products"
              className="block text-center text-xs font-bold tracking-wider text-neutral-300 uppercase transition-colors hover:text-orange-400"
            >
              {messages.continueShopping}
            </Link>

            <ul className="space-y-2 border-t border-white/10 pt-4 text-xs text-neutral-400">
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                <span>{messages.cartTrustWarranty}</span>
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                <span>{messages.cartTrustReady}</span>
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                <span>{messages.cartTrustSecure}</span>
              </li>
            </ul>
          </aside>
        </div>
      )}
      {state.status === 'success' && cart.items.length > 0 && showStickyCheckout && (
        <div
          data-store-light-card=""
          className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-800 bg-neutral-950/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-white shadow-[0_-8px_24px_rgba(0,0,0,0.25)] backdrop-blur-md lg:hidden"
        >
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-neutral-400">
                {messages.cartSubtotal} ({cart.total_quantity})
              </p>
              <p className="text-base font-black tabular-nums text-orange-400">
                {formatVnd(cart.subtotal)}
              </p>
            </div>
            <button
              type="button"
              disabled={!canCheckout}
              onClick={() => navigate('/checkout')}
              className="min-h-11 shrink-0 rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase shadow-sm transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-500"
            >
              {messages.proceedToCheckout}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
