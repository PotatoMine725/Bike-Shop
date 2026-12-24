import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { isMockApiEnabled } from '@/api/dataMode'
import {
  isPaidOrderStatus,
  isSafeStripeCheckoutUrl,
  type OrderPaymentStatusView,
} from '@/features/checkout/stripeOrderApi'
import { useCancelOrder, useOrderStatus } from '@/features/checkout/useStripeOrder'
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

export function CheckoutCancelPage() {
  const [searchParams] = useSearchParams()
  const code = searchParams.get('code')?.trim() ?? ''

  const [mockOrderOverride, setMockOrderOverride] = useState<OrderPaymentStatusView | null>(null)
  const { order: fetchedOrder, isLoading, isAuthRequired, isError, recheck, markAuthRequired, setOrderData } =
    useOrderStatus(code, { pollWhilePending: false })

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

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-neutral-950 px-6 py-8 text-white sm:px-10">
        <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
          {messages.stripeCancelPageTitle}
        </h1>
      </section>

      {!code ? (
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-8 text-center">
          <p className="text-base font-semibold text-neutral-800">{messages.stripeMissingCode}</p>
          <Link
            to="/cart"
            className="mt-5 inline-flex rounded-md bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
          >
            {messages.stripeBackToCart}
          </Link>
        </div>
      ) : isLoading ? (
        <div role="status" className="rounded-2xl border border-neutral-200 bg-white p-8 text-center">
          <p className="text-sm font-medium text-neutral-600">{messages.stripeCheckingPayment}</p>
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
      ) : isError && !order ? (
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
      ) : (
        <section className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm">
          {cancelError && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            >
              {cancelError}
            </p>
          )}

          {order?.status === 'cancelled' ? (
            <div className="space-y-3">
              <p className="text-lg font-bold text-neutral-900">{messages.stripeCancelSuccess}</p>
              <p className="text-sm text-neutral-600">
                {messages.stripeOrderCodeLabel}:{' '}
                <strong className="font-mono text-neutral-900">{order.code}</strong>
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  to="/cart"
                  className="inline-flex rounded-md bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
                >
                  {messages.stripeBackToCart}
                </Link>
                <Link
                  to="/products"
                  className="inline-flex rounded-md border border-neutral-300 bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-neutral-800 uppercase hover:border-orange-500"
                >
                  {messages.stripeContinueShopping}
                </Link>
              </div>
            </div>
          ) : order && isPaidOrderStatus(order.status) ? (
            <div className="space-y-3">
              <p className="text-lg font-bold text-emerald-800">
                {messages.stripeAlreadyPaidNotice}
              </p>
              <Link
                to="/account/orders"
                className="inline-flex rounded-md bg-neutral-950 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
              >
                {messages.stripeViewOrders}
              </Link>
            </div>
          ) : order?.status === 'pending_payment' ? (
            <div className="space-y-4">
              <h2 className="text-xl font-black text-neutral-950">
                {messages.stripeCancelHeadline}
              </h2>
              <p className="max-w-xl text-sm text-neutral-600">
                {holdUntil
                  ? `${messages.stripeCancelDescriptionUntilPrefix} ${holdUntil}${messages.stripeCancelDescriptionUntilSuffix}`
                  : messages.stripeCancelDescription}
              </p>
              <p className="text-sm text-neutral-700">
                {messages.stripeOrderCodeLabel}:{' '}
                <strong className="font-mono font-black text-neutral-950">{order.code}</strong>
              </p>

              <div className="flex flex-wrap gap-3 pt-2">
                {safeCheckoutUrl && (
                  <a
                    href={safeCheckoutUrl}
                    className="inline-flex rounded-md bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
                  >
                    {messages.stripeContinuePayment}
                  </a>
                )}

                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={cancelOrder}
                  className="rounded-md border border-red-300 bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-red-700 uppercase hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isCancelling ? messages.stripeCancellingOrder : messages.stripeCancelOrder}
                </button>

                <Link
                  to="/account/orders"
                  className="inline-flex rounded-md border border-neutral-300 bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-neutral-700 uppercase hover:border-orange-500"
                >
                  {messages.stripeViewOrders}
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-base font-semibold text-neutral-800">
                {messages.stripeOrderRefundNotice}
              </p>
              {order && (
                <p className="text-sm text-neutral-600">
                  {messages.stripeOrderCodeLabel}:{' '}
                  <strong className="font-mono text-neutral-900">{order.code}</strong>
                </p>
              )}
              <div className="flex flex-wrap gap-3 pt-2">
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
            </div>
          )}
        </section>
      )}
    </div>
  )
}
