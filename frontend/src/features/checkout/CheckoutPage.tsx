import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import {
  buildCheckoutPayload,
  validateCheckoutValues,
  type CheckoutFormValues,
} from '@/features/checkout/checkoutData'
import { useCheckout } from '@/features/checkout/useCheckout'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'

export interface CheckoutPageProps {
  onRedirect?: (url: string) => void
}

const HERO_BACKDROP_IMAGE =
  'https://images.unsplash.com/photo-1657103454905-dc1853cf3746?auto=format&fit=crop&w=1600&q=85'

const INITIAL_FORM: CheckoutFormValues = {
  contactEmail: '',
  recipient: '',
  phone: '',
  line: '',
  ward: '',
  district: '',
  province: '',
  note: '',
}

const INPUT_CLASS =
  'mt-1.5 w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3.5 py-2.5 text-base text-neutral-900 transition-colors placeholder:text-neutral-400 focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none sm:text-sm'

export function CheckoutPage({ onRedirect }: CheckoutPageProps) {
  const checkout = useCheckout(onRedirect)
  const [form, setForm] = useState<CheckoutFormValues>(INITIAL_FORM)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [couponInput, setCouponInput] = useState('')
  const [copiedCode, setCopiedCode] = useState(false)

  useEffect(() => {
    if (checkout.phase === 'completed' && typeof window.scrollTo === 'function') {
      const prefersReduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' })
    }
  }, [checkout.phase])

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(true)
      window.setTimeout(() => setCopiedCode(false), 2000)
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  }

  function updateField<K extends keyof CheckoutFormValues>(key: K, value: CheckoutFormValues[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (validationError) setValidationError(null)
    if (checkout.submitError) checkout.clearSubmitError()
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (checkout.isSubmitting) return

    const error = validateCheckoutValues(form)
    if (error) {
      setValidationError(error)
      return
    }

    setValidationError(null)
    await checkout.submit(buildCheckoutPayload(form))
  }

  const activeError = validationError ?? checkout.submitError
  const isCompleted = checkout.phase === 'completed'

  return (
    <div className="space-y-8">
      {/* Full-bleed dark editorial checkout header */}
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
            <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
              {messages.checkout}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-neutral-300">{messages.checkoutSubtitle}</p>
          </div>

          {/* 3-step checkout progress indicator */}
          <ol className="flex flex-wrap items-center gap-1.5 text-xs font-bold sm:gap-3" aria-hidden="true">
            <li className="flex items-center gap-1.5 text-emerald-400 sm:gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[11px] font-black text-emerald-400">
                ✓
              </span>
              <span className="whitespace-nowrap">{messages.checkoutStepCart}</span>
            </li>
            <li className="h-px w-4 bg-orange-500/50 sm:w-6" />
            <li className={`flex items-center gap-1.5 sm:gap-2 ${isCompleted ? 'text-emerald-400' : 'text-white'}`}>
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                  isCompleted
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-orange-500 text-white'
                }`}
              >
                {isCompleted ? '✓' : '2'}
              </span>
              <span className="whitespace-nowrap">{messages.checkoutStepPayment}</span>
            </li>
            <li className={`h-px w-4 sm:w-6 ${isCompleted ? 'bg-emerald-400/50' : 'bg-white/20'}`} />
            <li className={`flex items-center gap-1.5 sm:gap-2 ${isCompleted ? 'text-white' : 'text-neutral-400'}`}>
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
                  isCompleted
                    ? 'bg-emerald-500 text-neutral-950'
                    : 'border border-white/20 text-neutral-400'
                }`}
              >
                3
              </span>
              <span className="whitespace-nowrap">{messages.checkoutStepDone}</span>
            </li>
          </ol>
        </div>
      </section>

      {checkout.phase === 'loading' && (
        <div className="space-y-4">
          <p role="status" className="text-sm font-medium text-neutral-600">
            {messages.checkoutLoading}
          </p>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12" aria-hidden="true">
            <div className="h-96 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-100 lg:col-span-7" />
            <div className="h-80 animate-pulse rounded-2xl bg-neutral-200 lg:col-span-5" />
          </div>
        </div>
      )}

      {checkout.phase === 'auth_required' && (
        <div className="mx-auto max-w-xl rounded-2xl border border-neutral-200 bg-white p-10 text-center shadow-xs">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-neutral-950 text-orange-400">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-7 w-7"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
          <p className="mt-4 text-base font-bold text-neutral-900">{messages.checkoutAuthRequired}</p>
          <Link
            to="/login"
            className="mt-6 inline-flex rounded-lg bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
          >
            {messages.login}
          </Link>
        </div>
      )}

      {checkout.phase === 'quote_error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
        >
          <p className="text-sm font-medium">{checkout.quoteError ?? messages.checkoutQuoteError}</p>
          <button
            type="button"
            onClick={checkout.retryQuote}
            className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
          >
            {messages.retry}
          </button>
        </div>
      )}

      {checkout.phase === 'empty' && (
        <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-14 text-center">
          <p className="text-lg font-bold text-neutral-900">{messages.checkoutEmptyCart}</p>
          <Link
            to="/products"
            className="mt-6 inline-flex rounded-lg bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
          >
            {messages.checkoutBackToShop}
          </Link>
        </div>
      )}

      {checkout.phase === 'completed' && checkout.orderResult && (
        <section className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-emerald-100 bg-emerald-50/70 px-6 py-6 sm:px-8">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-xs">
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
                <p className="text-xs font-bold tracking-widest text-emerald-700 uppercase">
                  {messages.checkoutOrderCreatedTitle}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-sm text-neutral-600">{messages.checkoutOrderCodeLabel}:</span>
                  <strong className="rounded-md bg-white px-2.5 py-0.5 font-mono text-lg font-black text-neutral-950 ring-1 ring-neutral-200">
                    {checkout.orderResult.code}
                  </strong>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode(checkout.orderResult!.code)}
                    className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-700 transition-colors hover:border-orange-500 hover:text-orange-600"
                  >
                    {copiedCode ? messages.checkoutCopiedCode : messages.checkoutCopyCode}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-5 px-6 py-6 sm:px-8">
            <p className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-sm font-medium text-amber-900">
              {messages.checkoutPendingPaymentNote}
            </p>

            <div className="space-y-3 rounded-xl border border-neutral-100 bg-neutral-50/70 p-4">
              <p className="text-xs font-bold tracking-wider text-neutral-500 uppercase">
                {messages.checkoutConfirmationSummary}
              </p>
              <dl className="grid grid-cols-1 gap-2.5 text-sm sm:grid-cols-2">
                {form.recipient && (
                  <div>
                    <dt className="text-xs text-neutral-500">{messages.checkoutRecipient}</dt>
                    <dd className="font-semibold text-neutral-900">{form.recipient}</dd>
                  </div>
                )}
                {form.phone && (
                  <div>
                    <dt className="text-xs text-neutral-500">{messages.checkoutPhone}</dt>
                    <dd className="font-semibold tabular-nums text-neutral-900">{form.phone}</dd>
                  </div>
                )}
                {form.contactEmail && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-neutral-500">{messages.checkoutContactEmail}</dt>
                    <dd className="font-semibold text-neutral-900">{form.contactEmail}</dd>
                  </div>
                )}
                {form.line && (
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-neutral-500">{messages.checkoutShippingAddressLabel}</dt>
                    <dd className="font-semibold text-neutral-900">
                      {[form.line, form.ward, form.district, form.province].filter(Boolean).join(', ')}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="flex items-baseline justify-between border-t border-neutral-200/80 pt-3">
                <span className="text-sm font-bold text-neutral-800">{messages.checkoutTotal}</span>
                <span className="text-xl font-black tabular-nums text-orange-600">
                  {formatVnd(checkout.orderResult.total)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/account/orders"
                className="inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
              >
                {messages.checkoutViewOrders}
              </Link>
              <Link
                to="/products"
                className="inline-flex rounded-lg border border-neutral-300 bg-white px-6 py-3 text-xs font-bold tracking-wide text-neutral-800 uppercase transition-colors hover:border-neutral-950 hover:text-neutral-950"
              >
                {messages.checkoutBackToShop}
              </Link>
            </div>
          </div>
        </section>
      )}

      {checkout.phase === 'ready' && checkout.quote && (
        <form onSubmit={(event) => void handleSubmit(event)} noValidate>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <section className="space-y-6 rounded-2xl border border-neutral-200/90 bg-white p-6 shadow-xs sm:p-8 lg:col-span-7">
              <div className="border-b border-neutral-100 pb-4">
                <h2 className="text-lg font-black tracking-tight text-neutral-950 uppercase">
                  {messages.checkoutShippingHeading}
                </h2>
              </div>

              {activeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm font-medium text-red-700"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className="mt-0.5 h-4 w-4 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 8v4M12 16h.01" />
                  </svg>
                  <span>{activeError}</span>
                </div>
              )}

              {/* Group 1: Contact Info */}
              <fieldset className="space-y-4">
                <legend className="flex items-center gap-2 text-sm font-extrabold text-neutral-900">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950 text-[11px] font-bold text-white">
                    1
                  </span>
                  {messages.checkoutContactSection}
                </legend>

                <div>
                  <label
                    htmlFor="checkout-email"
                    className="block text-xs font-semibold text-neutral-700"
                  >
                    {messages.checkoutContactEmail}
                  </label>
                  <input
                    id="checkout-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    value={form.contactEmail}
                    onChange={(event) => updateField('contactEmail', event.target.value)}
                    placeholder={messages.checkoutEmailPlaceholder}
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="checkout-recipient"
                      className="block text-xs font-semibold text-neutral-700"
                    >
                      {messages.checkoutRecipient}
                    </label>
                    <input
                      id="checkout-recipient"
                      name="name"
                      type="text"
                      autoComplete="name"
                      required
                      maxLength={100}
                      value={form.recipient}
                      onChange={(event) => updateField('recipient', event.target.value)}
                      placeholder={messages.checkoutRecipientPlaceholder}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-phone"
                      className="block text-xs font-semibold text-neutral-700"
                    >
                      {messages.checkoutPhone}
                    </label>
                    <input
                      id="checkout-phone"
                      name="tel"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      value={form.phone}
                      onChange={(event) => updateField('phone', event.target.value)}
                      placeholder={messages.checkoutPhonePlaceholder}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </fieldset>

              {/* Group 2: Shipping Address */}
              <fieldset className="space-y-4 border-t border-neutral-100 pt-6">
                <legend className="flex items-center gap-2 text-sm font-extrabold text-neutral-900">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-950 text-[11px] font-bold text-white">
                    2
                  </span>
                  {messages.checkoutAddressSection}
                </legend>

                <div>
                  <label
                    htmlFor="checkout-line"
                    className="block text-xs font-semibold text-neutral-700"
                  >
                    {messages.checkoutLine}
                  </label>
                  <input
                    id="checkout-line"
                    name="street-address"
                    type="text"
                    autoComplete="street-address"
                    required
                    maxLength={255}
                    value={form.line}
                    onChange={(event) => updateField('line', event.target.value)}
                    placeholder={messages.checkoutLinePlaceholder}
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
                  <div>
                    <label
                      htmlFor="checkout-ward"
                      className="block text-xs font-semibold text-neutral-700"
                    >
                      {messages.checkoutWard}
                    </label>
                    <input
                      id="checkout-ward"
                      type="text"
                      required
                      maxLength={100}
                      value={form.ward}
                      onChange={(event) => updateField('ward', event.target.value)}
                      placeholder={messages.checkoutWardPlaceholder}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-district"
                      className="block text-xs font-semibold text-neutral-700"
                    >
                      {messages.checkoutDistrict}
                    </label>
                    <input
                      id="checkout-district"
                      type="text"
                      maxLength={100}
                      value={form.district}
                      onChange={(event) => updateField('district', event.target.value)}
                      placeholder={messages.checkoutDistrictPlaceholder}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-province"
                      className="block text-xs font-semibold text-neutral-700"
                    >
                      {messages.checkoutProvince}
                    </label>
                    <input
                      id="checkout-province"
                      name="address-level1"
                      type="text"
                      autoComplete="address-level1"
                      required
                      maxLength={100}
                      value={form.province}
                      onChange={(event) => updateField('province', event.target.value)}
                      placeholder={messages.checkoutProvincePlaceholder}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </fieldset>

              {/* Group 3: Delivery Note */}
              <fieldset className="space-y-3 border-t border-neutral-100 pt-6">
                <legend className="flex items-center gap-2 text-sm font-extrabold text-neutral-900">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neutral-200 text-[11px] font-bold text-neutral-700">
                    3
                  </span>
                  {messages.checkoutNoteSection}
                </legend>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="checkout-note"
                      className="block text-xs font-semibold text-neutral-700"
                    >
                      {messages.checkoutNote}
                    </label>
                    <span className="text-[11px] tabular-nums text-neutral-400">
                      {form.note.length}/500
                    </span>
                  </div>
                  <textarea
                    id="checkout-note"
                    rows={3}
                    maxLength={500}
                    value={form.note}
                    onChange={(event) => updateField('note', event.target.value)}
                    placeholder={messages.checkoutNotePlaceholder}
                    className={INPUT_CLASS}
                  />
                </div>
              </fieldset>
            </section>

            {/* Sticky Dark Charcoal Payment Summary */}
            <aside
              data-store-light-card=""
              className="space-y-5 rounded-2xl border border-neutral-800 bg-neutral-950 p-6 text-white shadow-lg lg:sticky lg:top-24 lg:col-span-5 lg:self-start"
            >
              <h2 className="text-lg font-black tracking-wide uppercase">
                {messages.checkoutSummaryHeading}
              </h2>

              {checkout.items.length > 0 && (
                <ul className="divide-y divide-white/10 text-sm">
                  {checkout.items.map((item) => (
                    <li
                      key={item.variant_id}
                      className="flex items-start justify-between gap-3 py-3.5 first:pt-0"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-white">{item.product_name}</p>
                        <p className="mt-0.5 flex items-center gap-2 text-xs text-neutral-400">
                          <span className="font-mono">{item.sku}</span>
                          <span className="rounded bg-white/10 px-1.5 py-0.5 font-bold tabular-nums text-neutral-200">
                            ×{item.quantity}
                          </span>
                        </p>
                      </div>
                      <p className="shrink-0 font-bold tabular-nums text-neutral-200">
                        {formatVnd(item.unit_price * item.quantity)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              {/* Coupon Code Preview */}
              <div className="space-y-2.5 border-t border-white/10 pt-4">
                <label
                  htmlFor="checkout-coupon"
                  className="block text-xs font-bold tracking-wider text-neutral-300 uppercase"
                >
                  {messages.checkoutCouponLabel}
                </label>

                {checkout.appliedCoupon ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-bold tracking-wide text-emerald-300">
                        {checkout.appliedCoupon.code}
                      </span>
                      <span className="ml-2 font-semibold text-emerald-200 tabular-nums">
                        (-{formatVnd(checkout.appliedCoupon.discount)})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        checkout.removeCoupon()
                        setCouponInput('')
                      }}
                      className="shrink-0 rounded-md px-2 py-1 text-xs font-bold text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      {messages.checkoutCouponRemove}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      id="checkout-coupon"
                      type="text"
                      maxLength={64}
                      value={couponInput}
                      onChange={(event) => setCouponInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          void checkout.applyCoupon(couponInput)
                        }
                      }}
                      placeholder={messages.checkoutCouponPlaceholder}
                      data-checkout-coupon-input=""
                      className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-neutral-500 transition-colors focus:border-orange-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={checkout.isApplyingCoupon}
                      onClick={() => void checkout.applyCoupon(couponInput)}
                      data-checkout-coupon-btn=""
                      className="inline-flex h-[38px] w-[104px] shrink-0 items-center justify-center rounded-lg border border-orange-500/60 bg-orange-500/15 px-3 text-xs font-bold tracking-wide text-orange-300 uppercase transition-colors hover:bg-orange-500 hover:text-white disabled:opacity-60"
                    >
                      {checkout.isApplyingCoupon ? (
                        <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                      ) : (
                        messages.checkoutCouponApply
                      )}
                    </button>
                  </div>
                )}

                {checkout.couponError && (
                  <p role="alert" className="text-xs font-medium text-red-400">
                    {checkout.couponError}
                  </p>
                )}
              </div>

              {(() => {
                const effectiveDiscount = checkout.appliedCoupon
                  ? checkout.appliedCoupon.discount
                  : checkout.quote.discount
                const effectiveTotal = Math.max(
                  0,
                  checkout.quote.subtotal - effectiveDiscount + checkout.quote.shipping_fee,
                )
                return (
                  <dl className="space-y-3 border-y border-white/10 py-4 text-sm">
                    <div className="flex items-center justify-between">
                      <dt className="text-neutral-400">{messages.checkoutSubtotal}</dt>
                      <dd className="font-bold tabular-nums">
                        {formatVnd(checkout.quote.subtotal)}
                      </dd>
                    </div>
                    {effectiveDiscount > 0 && (
                      <div className="flex items-center justify-between">
                        <dt className="text-neutral-400">{messages.checkoutDiscount}</dt>
                        <dd
                          data-testid="checkout-discount"
                          className="font-bold tabular-nums text-emerald-400"
                        >
                          -{formatVnd(effectiveDiscount)}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <dt className="text-neutral-400">{messages.checkoutShippingFee}</dt>
                      <dd
                        data-testid="checkout-shipping-fee"
                        className={`font-bold tabular-nums ${
                          checkout.quote.shipping_fee === 0 ? 'text-emerald-400' : 'text-white'
                        }`}
                      >
                        {checkout.quote.shipping_fee === 0
                          ? messages.checkoutFreeShipping
                          : formatVnd(checkout.quote.shipping_fee)}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between pt-2 text-base">
                      <dt className="font-bold text-white">{messages.checkoutTotal}</dt>
                      <dd
                        data-testid="checkout-total"
                        className="text-2xl font-black tabular-nums text-orange-400"
                      >
                        {formatVnd(effectiveTotal)}
                      </dd>
                    </div>
                  </dl>
                )
              })()}

              <p className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs leading-relaxed text-neutral-300">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
                </svg>
                <span>{messages.checkoutStripeTrustNote}</span>
              </p>

              <button
                type="submit"
                disabled={checkout.isSubmitting}
                className="cta-light-sweep w-full rounded-lg bg-orange-500 px-5 py-3.5 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:bg-neutral-800 disabled:text-neutral-500"
              >
                {checkout.isSubmitting ? messages.checkoutSubmitting : messages.checkoutSubmit}
              </button>

              <Link
                to="/cart"
                className="block text-center text-xs font-bold tracking-wider text-neutral-300 uppercase transition-colors hover:text-orange-400"
              >
                {messages.checkoutBackToCart}
              </Link>
            </aside>
          </div>
        </form>
      )}
    </div>
  )
}
