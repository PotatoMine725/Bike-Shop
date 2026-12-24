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

  const { order, isLoading, isAuthRequired, isError, recheck } = useOrderStatus(code, {
    pollWhilePending: true,
    pollIntervalMs,
    maxPollAttempts,
  })

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-neutral-950 px-6 py-8 text-white sm:px-10">
        <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
          {messages.stripeSuccessPageTitle}
        </h1>
      </section>

      {!code ? (
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-8 text-center">
          <p className="text-base font-semibold text-neutral-800">{messages.stripeMissingCode}</p>
          <Link
            to="/account/orders"
            className="mt-5 inline-flex rounded-md bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
          >
            {messages.stripeViewOrders}
          </Link>
        </div>
      ) : isLoading ? (
        <div
          role="status"
          className="rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm"
        >
          <div
            aria-hidden="true"
            className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-neutral-200 border-t-orange-500"
          />
          <p className="mt-4 text-sm font-semibold text-neutral-700">
            {messages.stripeCheckingPayment}
          </p>
          <p className="mt-1 font-mono text-xs text-neutral-500">{code}</p>
        </div>
      ) : isAuthRequired ? (
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-8 text-center">
          <p className="text-base font-semibold text-neutral-800">{messages.stripeAuthRequired}</p>
          <Link
            to="/login"
            className="mt-5 inline-flex rounded-md bg-orange-500 px-6 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
          >
            {messages.login}
          </Link>
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
        >
          <p className="text-sm font-medium">{messages.stripeLoadError}</p>
          <button
            type="button"
            onClick={recheck}
            className="rounded-md bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
          >
            {messages.retry}
          </button>
        </div>
      ) : order && isPaidOrderStatus(order.status) ? (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-8 text-emerald-950">
          <p className="text-xs font-bold tracking-widest text-emerald-700 uppercase">
            {messages.stripePaymentProviderLabel}
          </p>
          <h2 className="mt-1 text-2xl font-black text-emerald-950">{messages.stripePaidTitle}</h2>
          <p className="mt-2 max-w-xl text-sm text-emerald-900">{messages.stripePaidDescription}</p>
          <dl className="mt-5 grid max-w-md grid-cols-2 gap-3 rounded-xl bg-white/80 p-4 text-sm">
            <div>
              <dt className="text-xs text-neutral-500">{messages.stripeOrderCodeLabel}</dt>
              <dd className="mt-0.5 font-mono font-black text-neutral-950">{order.code}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">{messages.stripeOrderTotalLabel}</dt>
              <dd className="mt-0.5 font-black text-orange-600 tabular-nums">
                {formatVnd(order.total)}
              </dd>
            </div>
          </dl>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/account/orders"
              className="inline-flex rounded-md bg-neutral-950 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
            >
              {messages.stripeViewOrders}
            </Link>
            <Link
              to="/products"
              className="inline-flex rounded-md border border-neutral-300 bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-neutral-800 uppercase hover:border-orange-500"
            >
              {messages.stripeContinueShopping}
            </Link>
          </div>
        </section>
      ) : order?.status === 'pending_payment' ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-amber-950">
          <h2 className="text-xl font-black">{messages.stripePendingTitle}</h2>
          <p className="mt-2 max-w-xl text-sm text-amber-900">{messages.stripePendingDescription}</p>
          <p className="mt-3 text-sm">
            {messages.stripeOrderCodeLabel}:{' '}
            <strong className="font-mono font-black">{order.code}</strong>
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={recheck}
              className="rounded-md bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
            >
              {messages.stripeRecheckStatus}
            </button>
            <Link
              to="/account/orders"
              className="inline-flex rounded-md border border-neutral-300 bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-neutral-800 uppercase hover:border-orange-500"
            >
              {messages.stripeViewOrders}
            </Link>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-neutral-200 bg-neutral-50 p-8">
          <p className="text-base font-semibold text-neutral-800">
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
              className="inline-flex rounded-md bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
            >
              {messages.stripeContinueShopping}
            </Link>
            <Link
              to="/account/orders"
              className="inline-flex rounded-md border border-neutral-300 bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-neutral-800 uppercase hover:border-orange-500"
            >
              {messages.stripeViewOrders}
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}
