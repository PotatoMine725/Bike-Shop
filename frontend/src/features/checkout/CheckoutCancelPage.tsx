import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { isMockApiEnabled } from '@/api/dataMode'
import {
  isPaidOrderStatus,
  isSafeStripeCheckoutUrl,
  type OrderPaymentStatusView,
} from '@/features/checkout/stripeOrderApi'
import { useCancelOrder, useOrderStatus } from '@/features/checkout/useStripeOrder'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'

function formatHoldUntil(expiresAt: string | null | undefined): string | null {
  if (!expiresAt) return null
  const parsed = new Date(expiresAt)
  if (Number.isNaN(parsed.getTime())) return null
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed)
}

function getRemainingSeconds(expiresAt: string | null | undefined): number | null {
  if (!expiresAt) return null
  const targetMs = new Date(expiresAt).getTime()
  if (Number.isNaN(targetMs)) return null
  return Math.max(0, Math.floor((targetMs - Date.now()) / 1000))
}

function formatCountdown(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  return hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`
}

export function CheckoutCancelPage() {
  const [searchParams] = useSearchParams()
  const code = searchParams.get('code')?.trim() ?? ''
  const [copied, setCopied] = useState(false)

  const [mockOrderOverride, setMockOrderOverride] = useState<OrderPaymentStatusView | null>(null)
  const {
    order: fetchedOrder,
    isLoading,
    isAuthRequired,
    isError,
    recheck,
    markAuthRequired,
    setOrderData,
  } = useOrderStatus(code, { pollWhilePending: false })

  const { cancelOrder, isCancelling, cancelError } = useCancelOrder(code, {
    onSuccess: (updated) => {
      if (isMockApiEnabled()) {
        setMockOrderOverride(updated)
      } else {
        setOrderData(updated)
      }
    },
    onAuthRequired: markAuthRequired,
  })

  const order =
    isMockApiEnabled() && mockOrderOverride?.code === code.trim().toUpperCase()
      ? mockOrderOverride
      : fetchedOrder

  const safeCheckoutUrl = isSafeStripeCheckoutUrl(order?.payment?.checkout_url)
    ? order.payment.checkout_url
    : null
  const holdUntil = formatHoldUntil(order?.expires_at)
  const expiresAt = order?.status === 'pending_payment' ? order.expires_at : null
  const [nowTick, setNowTick] = useState(0)

  useEffect(() => {
    if (!expiresAt) return
    const timer = window.setInterval(() => {
      setNowTick((tick) => tick + 1)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [expiresAt])

  const remainingSeconds = nowTick >= 0 ? getRemainingSeconds(expiresAt) : null

  async function handleCopy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard API may be unavailable
    }
  }

  return (
    <div className="space-y-8">
      {/* Full-bleed dark editorial header */}
      <section data-store-banner="" className="relative right-1/2 left-1/2 -mt-10 -mr-[50vw] -ml-[50vw] w-screen overflow-hidden bg-neutral-950 text-white sm:-mt-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 h-1 w-full bg-gradient-to-r from-orange-500 via-orange-500/60 to-transparent"
        />
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-10 sm:flex-row sm:items-end sm:justify-between sm:px-8 sm:py-12">
          <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
            {messages.stripeCancelPageTitle}
          </h1>

          <ol className="flex items-center gap-2 text-xs font-bold sm:gap-3" aria-hidden="true">
            <li className="flex items-center gap-2 text-emerald-400">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-[11px] font-black text-emerald-400">
                ✓
              </span>
              <span>{messages.stripeStepCart}</span>
            </li>
            <li className="h-px w-6 bg-orange-500/50" />
            <li className="flex items-center gap-2 text-white">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-500 text-[11px] font-black text-white">
                2
              </span>
              <span>{messages.stripeStepCheckout}</span>
            </li>
            <li className="h-px w-6 bg-white/20" />
            <li className="flex items-center gap-2 text-neutral-400">
              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/20 text-[11px]">
                3
              </span>
              <span>{messages.stripeStepDone}</span>
            </li>
          </ol>
        </div>
      </section>

      {!code ? (
        <div className="mx-auto max-w-xl rounded-2xl border border-neutral-200 bg-white p-10 text-center shadow-xs">
          <p className="text-base font-bold text-neutral-900">{messages.stripeMissingCode}</p>
          <Link
            to="/cart"
            className="mt-6 inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
          >
            {messages.stripeBackToCart}
          </Link>
        </div>
      ) : isLoading ? (
        <div
          role="status"
          className="mx-auto max-w-xl rounded-2xl border border-neutral-200 bg-white p-10 text-center shadow-xs"
        >
          <div
            aria-hidden="true"
            className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-neutral-200 border-t-orange-500"
          />
          <p className="mt-4 text-sm font-medium text-neutral-600">
            {messages.stripeCheckingPayment}
          </p>
        </div>
      ) : isAuthRequired ? (
        <div className="mx-auto max-w-xl rounded-2xl border border-neutral-200 bg-white p-10 text-center shadow-xs">
          <p className="text-base font-bold text-neutral-900">{messages.stripeAuthRequired}</p>
          <Link
            to="/login"
            className="mt-6 inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
          >
            {messages.login}
          </Link>
        </div>
      ) : isError && !order ? (
        <div
          role="alert"
          className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
        >
          <p className="text-sm font-medium">{messages.stripeLoadError}</p>
          <button
            type="button"
            onClick={recheck}
            className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
          >
            {messages.retry}
          </button>
        </div>
      ) : (
        <section className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-sm">
          {cancelError && (
            <div className="px-6 pt-6 sm:px-8">
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
              >
                {cancelError}
              </p>
            </div>
          )}

          {order?.status === 'cancelled' ? (
            <div className="space-y-5 p-6 sm:p-8">
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-600">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  >
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </div>
                <div>
                  <p className="text-lg font-black text-neutral-950">
                    {messages.stripeCancelSuccess}
                  </p>
                  <p className="mt-1 text-sm text-neutral-600">
                    {messages.stripeOrderCodeLabel}:{' '}
                    <strong className="font-mono text-neutral-950">{order.code}</strong>
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 border-t border-neutral-100 pt-5">
                <Link
                  to="/cart"
                  className="inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
                >
                  {messages.stripeBackToCart}
                </Link>
                <Link
                  to="/products"
                  className="inline-flex rounded-lg border border-neutral-300 bg-white px-6 py-3 text-xs font-bold tracking-wide text-neutral-800 uppercase transition-colors hover:border-neutral-950"
                >
                  {messages.stripeContinueShopping}
                </Link>
              </div>
            </div>
          ) : order && isPaidOrderStatus(order.status) ? (
            <div className="space-y-5 p-6 sm:p-8">
              <p className="text-lg font-black text-emerald-800">
                {messages.stripeAlreadyPaidNotice}
              </p>
              <Link
                to="/account/orders"
                className="inline-flex rounded-lg bg-neutral-950 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
              >
                {messages.stripeViewOrders}
              </Link>
            </div>
          ) : order?.status === 'pending_payment' ? (
            <>
              <div className="space-y-4 border-b border-amber-100 bg-amber-50/70 px-6 py-6 sm:px-8">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="h-6 w-6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 6v6l4 2" />
                      </svg>
                    </div>
                    <h2 className="text-xl leading-tight font-black tracking-tight text-neutral-950">
                      {messages.stripeCancelHeadline}
                    </h2>
                  </div>

                  {remainingSeconds !== null && (
                    <div
                      aria-live="off"
                      className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 ${
                        remainingSeconds === 0
                          ? 'border-red-200 bg-red-50 text-red-700'
                          : 'border-amber-200 bg-white text-neutral-950 shadow-2xs'
                      }`}
                    >
                      <span className="text-[11px] font-semibold text-neutral-500">
                        {remainingSeconds === 0
                          ? messages.stripeHoldExpiredLabel
                          : messages.stripeHoldRemainingLabel}
                      </span>
                      {remainingSeconds > 0 && (
                        <span className="font-mono text-base font-black tabular-nums text-orange-600">
                          {formatCountdown(remainingSeconds)}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <p className="text-sm leading-relaxed text-neutral-600">
                  {holdUntil
                    ? `${messages.stripeCancelDescriptionUntilPrefix} ${holdUntil}${messages.stripeCancelDescriptionUntilSuffix}`
                    : messages.stripeCancelDescription}
                </p>
              </div>

              <div className="space-y-6 px-6 py-6 sm:px-8">
                <dl className="grid grid-cols-1 gap-4 rounded-xl border border-neutral-100 bg-neutral-50/70 p-5 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-semibold text-neutral-500">
                      {messages.stripeOrderCodeLabel}
                    </dt>
                    <dd className="mt-1 flex items-center gap-2">
                      <span className="font-mono text-lg font-black text-neutral-950">
                        {order.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(order.code)}
                        className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-600 transition-colors hover:border-orange-500 hover:text-orange-600"
                      >
                        {copied ? messages.stripeCopiedCode : messages.stripeCopyCode}
                      </button>
                    </dd>
                  </div>
                  {typeof order.total === 'number' && (
                    <div>
                      <dt className="text-xs font-semibold text-neutral-500">
                        {messages.stripeOrderTotalLabel}
                      </dt>
                      <dd className="mt-1 text-xl font-black tabular-nums text-orange-600">
                        {formatVnd(order.total)}
                      </dd>
                    </div>
                  )}
                </dl>

                <div className="flex flex-wrap gap-3">
                  {safeCheckoutUrl && (
                    <a
                      href={safeCheckoutUrl}
                      className="inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
                    >
                      {messages.stripeContinuePayment}
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={isCancelling}
                    onClick={cancelOrder}
                    className="rounded-lg border border-red-300 bg-white px-5 py-3 text-xs font-bold tracking-wide text-red-700 uppercase transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isCancelling ? messages.stripeCancellingOrder : messages.stripeCancelOrder}
                  </button>

                  <Link
                    to="/account/orders"
                    className="inline-flex rounded-lg border border-neutral-300 bg-white px-5 py-3 text-xs font-bold tracking-wide text-neutral-700 uppercase transition-colors hover:border-neutral-950"
                  >
                    {messages.stripeViewOrders}
                  </Link>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4 p-6 sm:p-8">
              <p className="text-base font-bold text-neutral-900">
                {messages.stripeOrderRefundNotice}
              </p>
              {order && (
                <p className="text-sm text-neutral-600">
                  {messages.stripeOrderCodeLabel}:{' '}
                  <strong className="font-mono text-neutral-950">{order.code}</strong>
                </p>
              )}
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  to="/account/orders"
                  className="inline-flex rounded-lg bg-neutral-950 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
                >
                  {messages.stripeViewOrders}
                </Link>
                <Link
                  to="/products"
                  className="inline-flex rounded-lg border border-neutral-300 bg-white px-6 py-3 text-xs font-bold tracking-wide text-neutral-800 uppercase transition-colors hover:border-neutral-950"
                >
                  {messages.stripeContinueShopping}
                </Link>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
