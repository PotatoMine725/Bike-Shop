import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { isMockApiEnabled } from '@/api/dataMode'
import {
  isSafeStripeCheckoutUrl,
  isValidOrderStatusFilter,
  ORDER_STATUS_FILTERS,
  type OrderDetail,
  type OrderStatus,
} from '@/features/orders/ordersApi'
import {
  useCancelMyOrder,
  useMyOrders,
  useOrderDetail,
} from '@/features/orders/useMyOrders'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'

const PAGE_SIZE = 10

const STATUS_LABELS: Record<OrderStatus | '', string> = {
  '': messages.ordersStatusAll,
  pending_payment: messages.ordersStatusPendingPayment,
  paid: messages.ordersStatusPaid,
  processing: messages.ordersStatusProcessing,
  shipping: messages.ordersStatusShipping,
  delivered: messages.ordersStatusDelivered,
  cancelled: messages.ordersStatusCancelled,
  refunded: messages.ordersStatusRefunded,
}

const STATUS_BADGE_CLASSES: Record<string, string> = {
  pending_payment: 'bg-amber-100 text-amber-900 border-amber-200',
  paid: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  processing: 'bg-sky-100 text-sky-900 border-sky-200',
  shipping: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  delivered: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  cancelled: 'bg-neutral-200 text-neutral-700 border-neutral-300',
  refunded: 'bg-purple-100 text-purple-900 border-purple-200',
}

function getStatusLabel(status: string): string {
  return STATUS_LABELS[status as OrderStatus] ?? status
}

function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date)
}

function parsePage(raw: string | null): number {
  if (!raw) return 1
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
}

export function MyOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawStatus = searchParams.get('status')
  const statusFilter: OrderStatus | '' = isValidOrderStatusFilter(rawStatus) ? rawStatus : ''
  const page = parsePage(searchParams.get('page'))

  const [selectedCode, setSelectedCode] = useState<string | null>(null)
  const [mockCancelledCodes, setMockCancelledCodes] = useState<ReadonlySet<string>>(
    () => new Set(),
  )

  const {
    data: listData,
    isLoading: listLoading,
    isAuthRequired,
    isError: listError,
    retry: retryList,
    markAuthRequired,
  } = useMyOrders({ page, pageSize: PAGE_SIZE, status: statusFilter || undefined }, mockCancelledCodes)

  const {
    order: detailOrder,
    isLoading: detailLoading,
    isError: detailError,
    retry: retryDetail,
    setOrderDetail,
  } = useOrderDetail(selectedCode, mockCancelledCodes, markAuthRequired)

  const { cancelOrder, isCancelling, feedback, clearFeedback } = useCancelMyOrder({
    onSuccess: (updated: OrderDetail) => {
      if (isMockApiEnabled()) {
        setMockCancelledCodes((prev) => new Set([...prev, updated.code]))
      } else {
        setOrderDetail(updated)
      }
    },
    onAuthRequired: markAuthRequired,
  })

  const items = listData?.items ?? []
  const totalPages = Math.max(1, Math.ceil((listData?.total ?? 0) / PAGE_SIZE))

  function handleStatusChange(nextStatus: OrderStatus | '') {
    const next = new URLSearchParams()
    if (nextStatus) {
      next.set('status', nextStatus)
    }
    setSearchParams(next)
    setSelectedCode(null)
    clearFeedback()
  }

  function handlePageChange(nextPage: number) {
    const next = new URLSearchParams(searchParams)
    if (nextPage <= 1) {
      next.delete('page')
    } else {
      next.set('page', String(nextPage))
    }
    setSearchParams(next)
  }

  function handleSelectOrder(code: string) {
    setSelectedCode(code)
    clearFeedback()
  }

  const activeFeedback = feedback && feedback.code === selectedCode ? feedback : null
  const safeCheckoutUrl =
    detailOrder?.status === 'pending_payment' &&
    isSafeStripeCheckoutUrl(detailOrder.payment?.checkout_url)
      ? detailOrder.payment.checkout_url
      : null

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-neutral-950 px-6 py-8 text-white sm:px-10">
        <p className="text-xs font-bold tracking-widest text-orange-500 uppercase">
          {messages.ordersEyebrow}
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
          {messages.orders}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-300">{messages.ordersSubtitle}</p>
      </section>

      {isAuthRequired ? (
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-8 text-center">
          <p className="text-base font-semibold text-neutral-800">{messages.ordersAuthRequired}</p>
          <Link
            to="/login"
            className="mt-5 inline-flex rounded-md bg-orange-500 px-6 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
          >
            {messages.login}
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="group" aria-label={messages.orders}>
            {ORDER_STATUS_FILTERS.map((filterValue) => {
              const active = statusFilter === filterValue
              return (
                <button
                  key={filterValue || 'all'}
                  type="button"
                  onClick={() => handleStatusChange(filterValue)}
                  aria-pressed={active}
                  className={`rounded-full px-4 py-2 text-xs font-bold tracking-wide transition-colors ${
                    active
                      ? 'bg-orange-500 text-white'
                      : 'border border-neutral-200 bg-white text-neutral-700 hover:border-orange-400 hover:text-orange-600'
                  }`}
                >
                  {STATUS_LABELS[filterValue]}
                </button>
              )
            })}
          </div>

          {listLoading ? (
            <div
              role="status"
              className="rounded-2xl border border-neutral-200 bg-white p-10 text-center"
            >
              <p className="text-sm font-medium text-neutral-600">{messages.ordersLoading}</p>
            </div>
          ) : listError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
            >
              <p className="text-sm font-medium">{messages.ordersLoadError}</p>
              <button
                type="button"
                onClick={retryList}
                className="rounded-md bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
              >
                {messages.retry}
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-10 text-center">
              <p className="text-base font-semibold text-neutral-800">
                {statusFilter ? messages.ordersFilteredEmpty : messages.ordersEmpty}
              </p>
              <Link
                to="/products"
                className="mt-5 inline-flex rounded-md bg-orange-500 px-6 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
              >
                {messages.ordersExploreProducts}
              </Link>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start">
              <div className="space-y-4">
                <ul className="space-y-3">
                  {items.map((order) => {
                    const isSelected = selectedCode === order.code
                    const badgeClass =
                      STATUS_BADGE_CLASSES[order.status] ??
                      'bg-neutral-100 text-neutral-700 border-neutral-200'
                    return (
                      <li key={order.code}>
                        <button
                          type="button"
                          onClick={() => handleSelectOrder(order.code)}
                          className={`w-full rounded-2xl border p-5 text-left transition-all ${
                            isSelected
                              ? 'border-orange-500 bg-orange-50/40 shadow-sm ring-1 ring-orange-500'
                              : 'border-neutral-200 bg-white hover:border-neutral-400'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-sm font-black text-neutral-950">
                              {order.code}
                            </span>
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${badgeClass}`}
                            >
                              {getStatusLabel(order.status)}
                            </span>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
                            <span>
                              {order.item_count} {messages.ordersItemCountSuffix} ·{' '}
                              {formatDateTime(order.created_at)}
                            </span>
                            <span className="text-base font-black text-orange-600 tabular-nums">
                              {formatVnd(order.total)}
                            </span>
                          </div>
                        </button>
                      </li>
                    )
                  })}
                </ul>

                {totalPages > 1 && (
                  <nav
                    aria-label={messages.orders}
                    className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs font-semibold text-neutral-700"
                  >
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => handlePageChange(page - 1)}
                      className="rounded-md border border-neutral-300 px-3 py-1.5 hover:border-orange-500 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {messages.ordersPaginationPrev}
                    </button>
                    <span>
                      {messages.ordersPaginationPage} {page} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => handlePageChange(page + 1)}
                      className="rounded-md border border-neutral-300 px-3 py-1.5 hover:border-orange-500 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {messages.ordersPaginationNext}
                    </button>
                  </nav>
                )}
              </div>

              <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
                {!selectedCode ? (
                  <p className="py-10 text-center text-sm text-neutral-500">
                    {messages.ordersSelectPrompt}
                  </p>
                ) : detailLoading ? (
                  <p role="status" className="py-10 text-center text-sm text-neutral-600">
                    {messages.ordersDetailLoading}
                  </p>
                ) : detailError || !detailOrder ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"
                  >
                    <p className="text-sm font-medium">{messages.ordersDetailLoadError}</p>
                    <button
                      type="button"
                      onClick={retryDetail}
                      className="rounded-md bg-red-700 px-3 py-1.5 text-xs font-bold text-white uppercase hover:bg-red-800"
                    >
                      {messages.retry}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-200 pb-4">
                      <div>
                        <p className="text-xs font-bold tracking-wider text-neutral-500 uppercase">
                          {messages.ordersDetailTitle}
                        </p>
                        <h2 className="mt-0.5 font-mono text-xl font-black text-neutral-950">
                          {detailOrder.code}
                        </h2>
                        <p className="mt-1 text-xs text-neutral-500">
                          {formatDateTime(detailOrder.created_at)}
                        </p>
                      </div>
                      <span
                        className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${
                          STATUS_BADGE_CLASSES[detailOrder.status] ??
                          'bg-neutral-100 text-neutral-700 border-neutral-200'
                        }`}
                      >
                        {getStatusLabel(detailOrder.status)}
                      </span>
                    </div>

                    {activeFeedback && (
                      <p
                        role="alert"
                        className={`rounded-lg border px-4 py-3 text-sm font-medium ${
                          activeFeedback.kind === 'error'
                            ? 'border-red-200 bg-red-50 text-red-700'
                            : activeFeedback.kind === 'success'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-900'
                        }`}
                      >
                        {activeFeedback.message}
                      </p>
                    )}

                    {detailOrder.items && detailOrder.items.length > 0 && (
                      <div>
                        <h3 className="text-xs font-bold tracking-wider text-neutral-500 uppercase">
                          {messages.ordersItemsHeading}
                        </h3>
                        <ul className="mt-3 divide-y divide-neutral-100 rounded-xl border border-neutral-100 bg-neutral-50/60 px-4">
                          {detailOrder.items.map((item, idx) => (
                            <li
                              key={`${item.variant_sku ?? item.product_name}-${idx}`}
                              className="flex items-start justify-between gap-4 py-3 text-sm"
                            >
                              <div>
                                <p className="font-bold text-neutral-900">{item.product_name}</p>
                                <p className="text-xs text-neutral-500">
                                  {[item.variant_label, item.variant_sku]
                                    .filter(Boolean)
                                    .join(' · ')}{' '}
                                  × {item.quantity}
                                </p>
                              </div>
                              <span className="shrink-0 font-bold text-neutral-900 tabular-nums">
                                {formatVnd(item.line_total)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {detailOrder.shipping_address && (
                      <div>
                        <h3 className="text-xs font-bold tracking-wider text-neutral-500 uppercase">
                          {messages.ordersShippingHeading}
                        </h3>
                        <div className="mt-2 rounded-xl border border-neutral-100 bg-neutral-50/60 p-4 text-sm text-neutral-700">
                          {detailOrder.shipping_address.full_name && (
                            <p className="font-bold text-neutral-950">
                              {detailOrder.shipping_address.full_name}
                            </p>
                          )}
                          {detailOrder.shipping_address.phone && (
                            <p className="text-xs text-neutral-600">
                              {detailOrder.shipping_address.phone}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-neutral-600">
                            {[
                              detailOrder.shipping_address.address_line,
                              detailOrder.shipping_address.ward,
                              detailOrder.shipping_address.district,
                              detailOrder.shipping_address.province,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                          {detailOrder.note && (
                            <p className="mt-2 text-xs text-neutral-500">
                              {messages.ordersNoteLabel}: {detailOrder.note}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    <dl className="space-y-2 rounded-xl bg-neutral-950 p-5 text-sm text-neutral-200">
                      {typeof detailOrder.subtotal === 'number' && (
                        <div className="flex justify-between">
                          <dt className="text-neutral-400">{messages.ordersSubtotalLabel}</dt>
                          <dd className="font-semibold tabular-nums">
                            {formatVnd(detailOrder.subtotal)}
                          </dd>
                        </div>
                      )}
                      {typeof detailOrder.shipping_fee === 'number' && (
                        <div className="flex justify-between">
                          <dt className="text-neutral-400">{messages.ordersShippingFeeLabel}</dt>
                          <dd className="font-semibold tabular-nums">
                            {detailOrder.shipping_fee === 0
                              ? messages.ordersShippingFree
                              : formatVnd(detailOrder.shipping_fee)}
                          </dd>
                        </div>
                      )}
                      {typeof detailOrder.discount_amount === 'number' &&
                        detailOrder.discount_amount > 0 && (
                          <div className="flex justify-between">
                            <dt className="text-neutral-400">{messages.ordersDiscountLabel}</dt>
                            <dd className="font-semibold text-emerald-400 tabular-nums">
                              -{formatVnd(detailOrder.discount_amount)}
                            </dd>
                          </div>
                        )}
                      <div className="flex justify-between border-t border-neutral-800 pt-3 text-base font-black text-white">
                        <dt>{messages.ordersTotalLabel}</dt>
                        <dd className="text-orange-500 tabular-nums">
                          {formatVnd(detailOrder.total)}
                        </dd>
                      </div>
                    </dl>

                    {detailOrder.status === 'pending_payment' && (
                      <div className="flex flex-wrap gap-3">
                        {safeCheckoutUrl && (
                          <a
                            href={safeCheckoutUrl}
                            className="inline-flex rounded-md bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
                          >
                            {messages.ordersContinuePayment}
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={isCancelling}
                          onClick={() => cancelOrder(detailOrder.code)}
                          className="rounded-md border border-red-300 bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-red-700 uppercase hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isCancelling ? messages.ordersCancelling : messages.ordersCancelButton}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  )
}
