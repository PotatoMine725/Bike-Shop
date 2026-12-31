import { useRef, useState } from 'react'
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

const HERO_BACKDROP_IMAGE =
  'https://images.unsplash.com/photo-1666477934090-63f55266b21c?auto=format&fit=crop&w=1600&q=85'

const STATUS_LABELS: Record<OrderStatus | '', string> = {
  '': messages.ordersStatusAll,
  pending_payment: messages.ordersStatusPendingPayment,
  paid: messages.ordersStatusPaid,
  processing: messages.ordersStatusProcessing,
  shipping: messages.ordersStatusShipping,
  delivered: messages.ordersStatusDelivered,
  cancelled: messages.ordersStatusCancelled,
  refunding: messages.ordersStatusRefunding,
  refunded: messages.ordersStatusRefunded,
}

const STATUS_BADGE_CLASSES: Record<string, string> = {
  pending_payment: 'bg-neutral-100 text-neutral-800 border-neutral-200/90',
  paid: 'bg-neutral-100 text-neutral-800 border-neutral-200/90',
  processing: 'bg-neutral-100 text-neutral-800 border-neutral-200/90',
  shipping: 'bg-neutral-100 text-neutral-800 border-neutral-200/90',
  delivered: 'bg-neutral-100 text-neutral-800 border-neutral-200/90',
  cancelled: 'bg-neutral-100 text-neutral-500 border-neutral-200/80',
  refunding: 'bg-neutral-100 text-neutral-800 border-neutral-200/90',
  refunded: 'bg-neutral-100 text-neutral-700 border-neutral-200/90',
}

const STATUS_DOT_CLASSES: Record<string, string> = {
  pending_payment: 'bg-amber-500',
  paid: 'bg-emerald-500',
  processing: 'bg-sky-500',
  shipping: 'bg-indigo-500',
  delivered: 'bg-emerald-500',
  cancelled: 'bg-neutral-400',
  refunding: 'bg-fuchsia-500',
  refunded: 'bg-purple-500',
}

const PROGRESS_STEPS: { status: OrderStatus; label: string }[] = [
  { status: 'pending_payment', label: messages.ordersStatusPendingPayment },
  { status: 'paid', label: messages.ordersStatusPaid },
  { status: 'processing', label: messages.ordersStatusProcessing },
  { status: 'shipping', label: messages.ordersStatusShipping },
  { status: 'delivered', label: messages.ordersStatusDelivered },
]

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
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const [mockCancelledCodes, setMockCancelledCodes] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const listSectionRef = useRef<HTMLDivElement>(null)
  const detailSectionRef = useRef<HTMLElement>(null)

  const {
    data: listData,
    isLoading: listLoading,
    isFetching: listUpdating,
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
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.requestAnimationFrame(() => {
        detailSectionRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      })
    }
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(code)
      window.setTimeout(() => setCopiedCode(null), 2000)
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  const activeFeedback = feedback && feedback.code === selectedCode ? feedback : null
  const safeCheckoutUrl =
    detailOrder?.status === 'pending_payment' &&
    isSafeStripeCheckoutUrl(detailOrder.payment?.checkout_url)
      ? detailOrder.payment.checkout_url
      : null

  const activeStepIndex = detailOrder
    ? PROGRESS_STEPS.findIndex((step) => step.status === detailOrder.status)
    : -1

  return (
    <div className="space-y-8">
      {/* Full-bleed dark editorial orders header */}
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
            <p className="text-xs font-bold tracking-[0.2em] text-orange-400 uppercase">
              {messages.ordersEyebrow}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
                {messages.orders}
              </h1>
              {!isAuthRequired && listData && (
                <span className="rounded-full bg-white/10 px-3 py-0.5 text-xs font-bold tabular-nums text-orange-400">
                  {listData.total} {messages.ordersCountSuffix}
                </span>
              )}
            </div>
            <p className="mt-2 max-w-2xl text-sm text-neutral-300">{messages.ordersSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-end">
            <Link
              to="/account"
              className="inline-flex rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-xs font-bold tracking-wider text-white uppercase transition-colors hover:border-white/40 hover:bg-white/10"
            >
              {messages.ordersBackToAccount}
            </Link>
            <Link
              to="/products"
              className="inline-flex rounded-lg bg-orange-500 px-4 py-2 text-xs font-bold tracking-wider text-white uppercase transition-colors hover:bg-orange-600"
            >
              {messages.ordersContinueShopping}
            </Link>
          </div>
        </div>
      </section>

      {isAuthRequired ? (
        <div className="mx-auto max-w-xl rounded-2xl border border-neutral-200 bg-white p-10 text-center shadow-xs">
          <p className="text-base font-bold text-neutral-900">{messages.ordersAuthRequired}</p>
          <Link
            to="/login"
            className="mt-6 inline-flex rounded-lg bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
          >
            {messages.login}
          </Link>
        </div>
      ) : (
        <>
          {/* Status filter pills bar */}
          <div className="rounded-2xl border border-neutral-200/90 bg-white p-3 shadow-xs sm:p-3.5">
            <div
              className="flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
              role="group"
              aria-label={messages.orders}
            >
              {ORDER_STATUS_FILTERS.map((filterValue) => {
                const active = statusFilter === filterValue
                return (
                  <button
                    key={filterValue || 'all'}
                    type="button"
                    onClick={() => handleStatusChange(filterValue)}
                    aria-pressed={active}
                    className={`min-h-9 shrink-0 rounded-full border px-4 py-1.5 text-xs font-bold tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                      active
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-orange-500 hover:text-orange-600'
                    }`}
                  >
                    {STATUS_LABELS[filterValue]}
                  </button>
                )
              })}
            </div>
          </div>

          {listLoading ? (
            <div className="space-y-4">
              <p role="status" className="text-sm font-medium text-neutral-600">
                {messages.ordersLoading}
              </p>
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" aria-hidden="true">
                <div className="space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-24 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-100"
                    />
                  ))}
                </div>
                <div className="h-72 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-100" />
              </div>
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
                className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
              >
                {messages.retry}
              </button>
            </div>
          ) : items.length === 0 ? (
            <div
              className={`mx-auto max-w-xl rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-14 text-center transition-opacity duration-150 ${
                listUpdating ? 'opacity-60' : 'opacity-100'
              }`}
            >
              <p className="text-base font-bold text-neutral-900">
                {statusFilter ? messages.ordersFilteredEmpty : messages.ordersEmpty}
              </p>
              <Link
                to="/products"
                className="mt-6 inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
              >
                {messages.ordersExploreProducts}
              </Link>
            </div>
          ) : (
            <div
              className={`grid gap-6 transition-opacity duration-150 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start ${
                listUpdating ? 'opacity-60' : 'opacity-100'
              }`}
            >
              {/* Left: Order cards list */}
              <div ref={listSectionRef} className="space-y-4 scroll-mt-24">
                <ul className="space-y-3">
                  {items.map((order) => {
                    const isSelected = selectedCode === order.code
                    const badgeClass =
                      STATUS_BADGE_CLASSES[order.status] ??
                      'bg-neutral-100 text-neutral-700 border-neutral-200'
                    const dotClass = STATUS_DOT_CLASSES[order.status] ?? 'bg-neutral-400'

                    return (
                      <li key={order.code}>
                        <button
                          type="button"
                          onClick={() => handleSelectOrder(order.code)}
                          className={`group w-full rounded-2xl border p-5 text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                            isSelected
                              ? 'border-neutral-950 bg-neutral-50/90 shadow-xs ring-1 ring-neutral-950'
                              : 'border-neutral-200/90 bg-white hover:border-neutral-400'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-sm font-black text-neutral-950">
                              {order.code}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClass}`}
                            >
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 rounded-full ${dotClass}`}
                              />
                              {getStatusLabel(order.status)}
                            </span>
                          </div>
                          <div className="mt-3.5 flex flex-wrap items-baseline justify-between gap-2 border-t border-neutral-100 pt-3 text-xs text-neutral-500">
                            <span>
                              {order.item_count} {messages.ordersItemCountSuffix} ·{' '}
                              {formatDateTime(order.created_at)}
                            </span>
                            <span
                              className={`text-base font-black tabular-nums ${
                                isSelected ? 'text-orange-600' : 'text-neutral-950'
                              }`}
                            >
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
                      className="rounded-lg border border-neutral-300 px-3.5 py-1.5 transition-colors hover:border-orange-500 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {messages.ordersPaginationPrev}
                    </button>
                    <span className="tabular-nums">
                      {messages.ordersPaginationPage} {page} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => handlePageChange(page + 1)}
                      className="rounded-lg border border-neutral-300 px-3.5 py-1.5 transition-colors hover:border-orange-500 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {messages.ordersPaginationNext}
                    </button>
                  </nav>
                )}
              </div>

              {/* Right: Sticky order detail panel */}
              <section
                ref={detailSectionRef}
                className="scroll-mt-24 rounded-2xl border border-neutral-200/90 bg-white p-5 shadow-xs sm:p-6 lg:sticky lg:top-24"
              >
                {selectedCode && (
                  <div className="mb-4 flex items-center justify-between border-b border-neutral-100 pb-3 lg:hidden">
                    <button
                      type="button"
                      onClick={() =>
                        listSectionRef.current?.scrollIntoView?.({
                          behavior: 'smooth',
                          block: 'start',
                        })
                      }
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-bold text-neutral-700 transition-colors hover:border-orange-500 hover:text-orange-600"
                    >
                      ↑ {messages.ordersBackToList}
                    </button>
                  </div>
                )}
                {!selectedCode ? (
                  <div className="py-14 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-400">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className="h-6 w-6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                        <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
                      </svg>
                    </div>
                    <p className="mt-4 text-sm font-medium text-neutral-500">
                      {messages.ordersSelectPrompt}
                    </p>
                  </div>
                ) : detailLoading ? (
                  <div className="space-y-4 py-6">
                    <p role="status" className="text-center text-sm text-neutral-600">
                      {messages.ordersDetailLoading}
                    </p>
                    <div className="h-44 animate-pulse rounded-xl bg-neutral-100" aria-hidden="true" />
                  </div>
                ) : detailError || !detailOrder ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"
                  >
                    <p className="text-sm font-medium">{messages.ordersDetailLoadError}</p>
                    <button
                      type="button"
                      onClick={retryDetail}
                      className="rounded-lg bg-red-700 px-3.5 py-1.5 text-xs font-bold text-white uppercase hover:bg-red-800"
                    >
                      {messages.retry}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-4">
                      <div>
                        <p className="text-xs font-bold tracking-wider text-neutral-500 uppercase">
                          {messages.ordersDetailTitle}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <h2 className="font-mono text-xl font-black text-neutral-950">
                            {detailOrder.code}
                          </h2>
                          <button
                            type="button"
                            onClick={() => void handleCopyCode(detailOrder.code)}
                            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs font-semibold text-neutral-600 transition-colors hover:border-orange-500 hover:text-orange-600"
                          >
                            {copiedCode === detailOrder.code
                              ? messages.ordersCopiedCode
                              : messages.ordersCopyCode}
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-neutral-500">
                          {formatDateTime(detailOrder.created_at)}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                          STATUS_BADGE_CLASSES[detailOrder.status] ??
                          'bg-neutral-100 text-neutral-700 border-neutral-200'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            STATUS_DOT_CLASSES[detailOrder.status] ?? 'bg-neutral-400'
                          }`}
                        />
                        {getStatusLabel(detailOrder.status)}
                      </span>
                    </div>

                    {/* Order lifecycle progress stepper */}
                    {activeStepIndex >= 0 && (
                      <ol
                        aria-hidden="true"
                        className="grid grid-cols-1 gap-2 rounded-xl border border-neutral-100 bg-neutral-50/70 p-3 sm:grid-cols-5 sm:gap-1 sm:text-center"
                      >
                        {PROGRESS_STEPS.map((step, idx) => {
                          const completed = idx <= activeStepIndex
                          const current = idx === activeStepIndex
                          return (
                            <li
                              key={step.status}
                              className="flex items-center gap-2.5 sm:flex-col sm:gap-1.5"
                            >
                              <span
                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                                  current
                                    ? 'bg-orange-500 text-white ring-4 ring-orange-500/20'
                                    : completed
                                      ? 'bg-neutral-950 text-white'
                                      : 'bg-neutral-200 text-neutral-500'
                                }`}
                              >
                                {completed && !current ? '✓' : idx + 1}
                              </span>
                              <span
                                className={`text-xs leading-tight font-semibold sm:text-[10px] ${
                                  current
                                    ? 'text-orange-600'
                                    : completed
                                      ? 'text-neutral-900'
                                      : 'text-neutral-400'
                                }`}
                              >
                                {step.label}
                              </span>
                            </li>
                          )
                        })}
                      </ol>
                    )}

                    {activeFeedback && (
                      <p
                        role="alert"
                        className={`rounded-xl border px-4 py-3 text-sm font-medium ${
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
                        <ul className="mt-2.5 divide-y divide-neutral-100 rounded-xl border border-neutral-100 bg-neutral-50/60 px-4">
                          {detailOrder.items.map((item, idx) => (
                            <li
                              key={`${item.sku ?? item.product_name}-${idx}`}
                              className="flex items-start justify-between gap-4 py-3.5 text-sm"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-neutral-950">{item.product_name}</p>
                                <p className="mt-0.5 text-xs text-neutral-500">
                                  {[item.variant_label, item.sku].filter(Boolean).join(' · ')} ×{' '}
                                  {item.quantity}
                                </p>
                              </div>
                              <span className="shrink-0 font-bold tabular-nums text-neutral-950">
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
                        <div className="mt-2.5 space-y-2 rounded-xl border border-neutral-100 bg-neutral-50/60 p-4 text-sm text-neutral-700">
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            {detailOrder.shipping_address.recipient && (
                              <p className="font-bold text-neutral-950">
                                {detailOrder.shipping_address.recipient}
                              </p>
                            )}
                            {detailOrder.shipping_address.phone && (
                              <p className="text-xs font-medium tabular-nums text-neutral-500">
                                {detailOrder.shipping_address.phone}
                              </p>
                            )}
                          </div>
                          <p className="text-xs leading-relaxed text-neutral-600">
                            {[
                              detailOrder.shipping_address.line,
                              detailOrder.shipping_address.ward,
                              detailOrder.shipping_address.district,
                              detailOrder.shipping_address.province,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                          {detailOrder.note && (
                            <p className="border-t border-neutral-200/70 pt-2 text-xs text-neutral-500">
                              {messages.ordersNoteLabel}: {detailOrder.note}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    <dl className="space-y-2.5 rounded-2xl bg-neutral-950 p-5 text-sm text-neutral-200">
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
                          <dd
                            className={`font-semibold tabular-nums ${
                              detailOrder.shipping_fee === 0 ? 'text-emerald-400' : 'text-white'
                            }`}
                          >
                            {detailOrder.shipping_fee === 0
                              ? messages.ordersShippingFree
                              : formatVnd(detailOrder.shipping_fee)}
                          </dd>
                        </div>
                      )}
                      {typeof detailOrder.discount === 'number' && detailOrder.discount > 0 && (
                        <div className="flex justify-between">
                          <dt className="text-neutral-400">{messages.ordersDiscountLabel}</dt>
                          <dd className="font-semibold tabular-nums text-emerald-400">
                            -{formatVnd(detailOrder.discount)}
                          </dd>
                        </div>
                      )}
                      <div className="flex items-baseline justify-between border-t border-white/10 pt-3 text-base font-black text-white">
                        <dt>{messages.ordersTotalLabel}</dt>
                        <dd className="text-xl tabular-nums text-orange-400">
                          {formatVnd(detailOrder.total)}
                        </dd>
                      </div>
                    </dl>

                    {detailOrder.status === 'pending_payment' && (
                      <div className="flex flex-wrap gap-3">
                        {safeCheckoutUrl && (
                          <a
                            href={safeCheckoutUrl}
                            className="inline-flex flex-1 items-center justify-center rounded-lg bg-orange-500 px-5 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
                          >
                            {messages.ordersContinuePayment}
                          </a>
                        )}
                        <button
                          type="button"
                          disabled={isCancelling}
                          onClick={() => cancelOrder(detailOrder.code)}
                          className="rounded-lg border border-red-300 bg-white px-5 py-3 text-xs font-bold tracking-wide text-red-700 uppercase transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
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
