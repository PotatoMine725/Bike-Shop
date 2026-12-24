import { Link, useNavigate } from 'react-router-dom'

import { MAX_CART_LINE_QUANTITY, type CartLineStatus } from '@/features/cart/cartData'
import { useCart } from '@/features/cart/useCart'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'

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
      className="h-14 w-20 text-neutral-400"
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

  const hasInvalidLines = cart.items.some((item) => item.status !== 'ok')
  const canCheckout = cart.items.length > 0 && !hasInvalidLines && !state.isMutating

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-neutral-950 px-6 py-8 text-white sm:px-10">
        <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
          {messages.cart}
        </h1>
        <p className="mt-2 text-sm text-neutral-300">{messages.cartSubtitle}</p>
      </section>

      {state.adjustments.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 text-sm font-medium text-amber-900"
        >
          {messages.cartAdjustmentsNotice}
        </div>
      )}

      {state.status === 'loading' && (
        <div className="space-y-4">
          <p role="status" className="text-sm font-medium text-neutral-600">
            {messages.cartLoading}
          </p>
          <div className="h-48 animate-pulse rounded-xl bg-neutral-100" aria-hidden="true" />
        </div>
      )}

      {state.status === 'auth_required' && (
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-10 text-center">
          <p className="text-base font-semibold text-neutral-800">{messages.cartAuthRequired}</p>
          <Link
            to="/login"
            className="mt-5 inline-flex rounded-md bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase hover:bg-orange-600"
          >
            {messages.login}
          </Link>
        </div>
      )}

      {state.status === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-6 text-red-800"
        >
          <p className="text-sm font-medium">{state.errorMessage ?? messages.cartLoadError}</p>
          <button
            type="button"
            onClick={state.retry}
            className="rounded-md bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
          >
            {messages.retry}
          </button>
        </div>
      )}

      {state.status === 'success' && state.errorMessage && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {state.errorMessage}
        </p>
      )}

      {state.status === 'success' && cart.items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-14 text-center">
          <p className="text-lg font-bold text-neutral-900">{messages.cartEmpty}</p>
          <p className="mt-2 text-sm text-neutral-600">{messages.cartEmptyHint}</p>
          <Link
            to="/products"
            className="mt-6 inline-flex rounded-md bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
          >
            {messages.continueShopping}
          </Link>
        </div>
      )}

      {state.status === 'success' && cart.items.length > 0 && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <ul className="space-y-4 lg:col-span-8">
            {cart.items.map((item) => {
              const badge = statusBadge(item.status)
              const maxAllowed = Math.min(Math.max(item.stock, 0), MAX_CART_LINE_QUANTITY)
              const canIncrease =
                !state.isMutating && item.status === 'ok' && item.quantity < maxAllowed
              const canDecrease = !state.isMutating && item.quantity > 1
              const attrSummary = Object.values(item.attributes).filter(Boolean).join(' · ')

              return (
                <li
                  key={item.id}
                  className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
                    item.status === 'ok'
                      ? 'border-neutral-200 bg-white'
                      : 'border-red-200 bg-red-50/40'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-4">
                    <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-lg bg-neutral-100 p-2">
                      {item.image_url ? (
                        <img
                          src={item.image_url}
                          alt={item.product_name}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <BikeThumbPlaceholder />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <Link
                        to={`/products/${item.product_slug}`}
                        className="block text-base font-extrabold text-neutral-950 hover:text-orange-600"
                      >
                        {item.product_name}
                      </Link>
                      <p className="text-xs text-neutral-500">
                        <span className="font-mono">{item.sku}</span>
                        {attrSummary ? ` · ${attrSummary}` : ''}
                      </p>
                      <p className="text-sm font-bold text-orange-600">
                        {formatVnd(item.unit_price)}
                      </p>
                      {badge && (
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-xs font-bold uppercase ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-4 sm:flex-nowrap sm:justify-end">
                    <div className="inline-flex shrink-0 items-center rounded-md border border-neutral-300 bg-white">
                      <button
                        type="button"
                        aria-label={`${messages.cartDecreaseQuantity} ${item.product_name}`}
                        disabled={!canDecrease}
                        onClick={() => state.updateQuantity(item.id, item.quantity - 1)}
                        className="px-3 py-1.5 text-sm font-bold text-neutral-700 hover:text-orange-600 disabled:opacity-40"
                      >
                        −
                      </button>
                      <span className="min-w-8 text-center text-sm font-bold text-neutral-900 tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`${messages.cartIncreaseQuantity} ${item.product_name}`}
                        disabled={!canIncrease}
                        onClick={() => state.updateQuantity(item.id, item.quantity + 1)}
                        className="px-3 py-1.5 text-sm font-bold text-neutral-700 hover:text-orange-600 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>

                    <p className="w-28 shrink-0 text-right text-sm font-black text-neutral-950 tabular-nums">
                      {formatVnd(item.line_total)}
                    </p>

                    <button
                      type="button"
                      disabled={state.isMutating}
                      onClick={() => state.removeItem(item.id)}
                      className="w-10 shrink-0 text-right text-xs font-bold text-neutral-500 uppercase hover:text-red-600 disabled:opacity-40"
                    >
                      {messages.removeItem}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>

          <aside className="space-y-5 rounded-2xl border border-neutral-800 bg-neutral-950 p-6 text-white lg:col-span-4 lg:self-start">
            <h2 className="text-lg font-black tracking-wide uppercase">
              {messages.cartSummaryTitle}
            </h2>

            <dl className="space-y-3 border-y border-white/10 py-4 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-neutral-400">{messages.cartTotalQuantity}</dt>
                <dd className="font-bold">{cart.total_quantity}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-neutral-400">{messages.cartSubtotal}</dt>
                <dd data-testid="cart-subtotal" className="text-xl font-black text-orange-400">
                  {formatVnd(cart.subtotal)}
                </dd>
              </div>
            </dl>

            <p className="text-xs leading-relaxed text-neutral-400">{messages.cartShippingNote}</p>

            {hasInvalidLines && (
              <p className="rounded-md bg-red-500/15 px-3 py-2 text-xs font-medium text-red-300">
                {messages.cartResolveIssuesHint}
              </p>
            )}

            <button
              type="button"
              disabled={!canCheckout}
              onClick={() => navigate('/checkout')}
              className="w-full rounded-md bg-orange-500 px-5 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-neutral-700 disabled:text-neutral-400"
            >
              {messages.proceedToCheckout}
            </button>

            <Link
              to="/products"
              className="block text-center text-xs font-bold tracking-wider text-neutral-300 uppercase hover:text-orange-400"
            >
              ← {messages.continueShopping}
            </Link>
          </aside>
        </div>
      )}
    </div>
  )
}
