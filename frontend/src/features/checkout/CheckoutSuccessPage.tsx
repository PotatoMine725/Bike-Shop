import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { isPaidOrderStatus } from '@/features/checkout/stripeOrderApi'
import { useOrderStatus } from '@/features/checkout/useStripeOrder'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'

export interface CheckoutSuccessPageProps {
  pollIntervalMs?: number
  maxPollAttempts?: number
}

export function CheckoutSuccessPage({
  pollIntervalMs = 2000,
  maxPollAttempts = 5,
}: CheckoutSuccessPageProps) {
  const [searchParams] = useSearchParams()
  const code = searchParams.get('code')?.trim() ?? ''
  const [copied, setCopied] = useState(false)

  const { order, isLoading, isAuthRequired, isError, recheck } = useOrderStatus(code, {
    pollWhilePending: true,
    pollIntervalMs,
    maxPollAttempts,
  })

  const isPaid = Boolean(order && isPaidOrderStatus(order.status))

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
            {messages.stripeSuccessPageTitle}
          </h1>

          <ol className="flex items-center gap-2 text-xs font-bold sm:gap-3" aria-hidden="true">
            <li className="flex items-center gap-2 text-emerald-400">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-[11px] font-black text-emerald-400">
                ✓
              </span>
              <span>{messages.stripeStepCart}</span>
            </li>
            <li className="h-px w-6 bg-emerald-400/50" />
            <li className="flex items-center gap-2 text-emerald-400">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-[11px] font-black text-emerald-400">
                ✓
              </span>
              <span>{messages.stripeStepCheckout}</span>
            </li>
            <li className={`h-px w-6 ${isPaid ? 'bg-emerald-400/50' : 'bg-white/20'}`} />
            <li className={`flex items-center gap-2 ${isPaid ? 'text-white' : 'text-neutral-400'}`}>
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-black ${
                  isPaid
                    ? 'bg-emerald-500 text-neutral-950'
                    : 'bg-orange-500 text-white'
                }`}
              >
                {isPaid ? '✓' : '3'}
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
            to="/account/orders"
            className="mt-6 inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
          >
            {messages.stripeViewOrders}
          </Link>
        </div>
      ) : isLoading ? (
        <div
          role="status"
          className="mx-auto max-w-xl rounded-2xl border border-neutral-200 bg-white p-10 text-center shadow-xs"
        >
          <div
            aria-hidden="true"
            className="mx-auto h-11 w-11 animate-spin rounded-full border-4 border-neutral-200 border-t-orange-500"
          />
          <p className="mt-5 text-sm font-bold text-neutral-800">
            {messages.stripeCheckingPayment}
          </p>
          <p className="mt-1.5 font-mono text-xs text-neutral-500">{code}</p>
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
      ) : isError ? (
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
      ) : order && isPaid ? (
        <section className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-sm">
          <div className="space-y-3 border-b border-emerald-100 bg-emerald-50/70 px-6 py-6 sm:px-8">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-xs">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </div>
              <div>
                <p className="text-[11px] leading-none font-bold tracking-widest text-emerald-700 uppercase">
                  {messages.stripePaymentProviderLabel}
                </p>
                <h2 className="mt-1 text-2xl leading-tight font-black tracking-tight text-neutral-950">
                  {messages.stripePaidTitle}
                </h2>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-neutral-600">
              {messages.stripePaidDescription}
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
              <div>
                <dt className="text-xs font-semibold text-neutral-500">
                  {messages.stripeOrderTotalLabel}
                </dt>
                <dd className="mt-1 text-xl font-black tabular-nums text-orange-600">
                  {formatVnd(order.total)}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap gap-3">
              <Link
                to="/account/orders"
                className="inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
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
        </section>
      ) : order?.status === 'pending_payment' ? (
        <section className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-sm">
          <div className="flex items-start gap-4 border-b border-amber-100 bg-amber-50/70 px-6 py-6 sm:px-8">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-white">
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
            <div>
              <h2 className="text-xl font-black tracking-tight text-neutral-950">
                {messages.stripePendingTitle}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">
                {messages.stripePendingDescription}
              </p>
            </div>
          </div>

          <div className="space-y-5 px-6 py-6 sm:px-8">
            <p className="text-sm text-neutral-600">
              {messages.stripeOrderCodeLabel}:{' '}
              <strong className="ml-1 rounded-md bg-neutral-100 px-2.5 py-0.5 font-mono font-black text-neutral-950">
                {order.code}
              </strong>
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={recheck}
                className="rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
              >
                {messages.stripeRecheckStatus}
              </button>
              <Link
                to="/account/orders"
                className="inline-flex rounded-lg border border-neutral-300 bg-white px-6 py-3 text-xs font-bold tracking-wide text-neutral-800 uppercase transition-colors hover:border-neutral-950"
              >
                {messages.stripeViewOrders}
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <section className="mx-auto max-w-2xl rounded-2xl border border-neutral-200 bg-white p-8 shadow-xs">
          <p className="text-base font-bold text-neutral-900">
            {order?.status === 'cancelled'
              ? messages.stripeOrderCancelledNotice
              : messages.stripeOrderRefundNotice}
          </p>
          {order && (
            <p className="mt-2 text-sm text-neutral-600">
              {messages.stripeOrderCodeLabel}: <strong className="font-mono">{order.code}</strong>
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/products"
              className="inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
            >
              {messages.stripeContinueShopping}
            </Link>
            <Link
              to="/account/orders"
              className="inline-flex rounded-lg border border-neutral-300 bg-white px-6 py-3 text-xs font-bold tracking-wide text-neutral-800 uppercase transition-colors hover:border-neutral-950"
            >
              {messages.stripeViewOrders}
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}
