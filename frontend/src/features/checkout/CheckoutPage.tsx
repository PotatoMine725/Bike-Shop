import { useState, type FormEvent } from 'react'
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

export function CheckoutPage({ onRedirect }: CheckoutPageProps) {
  const checkout = useCheckout(onRedirect)
  const [form, setForm] = useState<CheckoutFormValues>(INITIAL_FORM)
  const [validationError, setValidationError] = useState<string | null>(null)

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

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-neutral-950 px-6 py-8 text-white sm:px-10">
        <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
          {messages.checkout}
        </h1>
        <p className="mt-2 text-sm text-neutral-300">{messages.checkoutSubtitle}</p>
      </section>

      {checkout.phase === 'loading' && (
        <div role="status" className="rounded-2xl border border-neutral-200 bg-white p-8 text-center">
          <p className="text-sm font-medium text-neutral-600">{messages.checkoutLoading}</p>
        </div>
      )}

      {checkout.phase === 'auth_required' && (
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-10 text-center">
          <p className="text-base font-semibold text-neutral-800">{messages.checkoutAuthRequired}</p>
          <Link
            to="/login"
            className="mt-5 inline-flex rounded-md bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase hover:bg-orange-600"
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
            className="rounded-md bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
          >
            {messages.retry}
          </button>
        </div>
      )}

      {checkout.phase === 'empty' && (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-14 text-center">
          <p className="text-base font-bold text-neutral-900">{messages.checkoutEmptyCart}</p>
          <Link
            to="/products"
            className="mt-5 inline-flex rounded-md bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase hover:bg-orange-600"
          >
            {messages.checkoutBackToShop}
          </Link>
        </div>
      )}

      {checkout.phase === 'completed' && checkout.orderResult && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-8 text-emerald-950">
          <p className="text-xs font-bold tracking-widest text-emerald-700 uppercase">
            {messages.checkoutOrderCreatedTitle}
          </p>
          <p className="mt-2 text-sm text-emerald-900">
            {messages.checkoutOrderCodeLabel}:{' '}
            <strong className="font-mono text-xl font-black text-neutral-950">
              {checkout.orderResult.code}
            </strong>
          </p>
          <p className="mt-2 text-sm font-semibold text-neutral-800">
            {messages.checkoutTotal}:{' '}
            <span className="text-orange-600">{formatVnd(checkout.orderResult.total)}</span>
          </p>
          <p className="mt-2 text-sm text-emerald-800">{messages.checkoutPendingPaymentNote}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to="/account/orders"
              className="inline-flex rounded-md bg-neutral-950 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
            >
              {messages.checkoutViewOrders}
            </Link>
            <Link
              to="/products"
              className="inline-flex rounded-md border border-neutral-300 bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-neutral-800 uppercase hover:border-orange-500"
            >
              {messages.checkoutBackToShop}
            </Link>
          </div>
        </section>
      )}

      {checkout.phase === 'ready' && checkout.quote && (
        <form onSubmit={(event) => void handleSubmit(event)} noValidate>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <section className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-6 lg:col-span-7">
              <h2 className="text-lg font-black tracking-wide text-neutral-950 uppercase">
                {messages.checkoutShippingHeading}
              </h2>

              {activeError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
                >
                  {activeError}
                </div>
              )}

              <div>
                <label
                  htmlFor="checkout-email"
                  className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
                >
                  {messages.checkoutContactEmail}
                </label>
                <input
                  id="checkout-email"
                  type="email"
                  required
                  value={form.contactEmail}
                  onChange={(event) => updateField('contactEmail', event.target.value)}
                  placeholder={messages.checkoutEmailPlaceholder}
                  className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="checkout-recipient"
                    className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
                  >
                    {messages.checkoutRecipient}
                  </label>
                  <input
                    id="checkout-recipient"
                    type="text"
                    required
                    maxLength={100}
                    value={form.recipient}
                    onChange={(event) => updateField('recipient', event.target.value)}
                    placeholder={messages.checkoutRecipientPlaceholder}
                    className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-phone"
                    className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
                  >
                    {messages.checkoutPhone}
                  </label>
                  <input
                    id="checkout-phone"
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(event) => updateField('phone', event.target.value)}
                    placeholder={messages.checkoutPhonePlaceholder}
                    className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="checkout-line"
                  className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
                >
                  {messages.checkoutLine}
                </label>
                <input
                  id="checkout-line"
                  type="text"
                  required
                  maxLength={255}
                  value={form.line}
                  onChange={(event) => updateField('line', event.target.value)}
                  placeholder={messages.checkoutLinePlaceholder}
                  className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-end">
                <div>
                  <label
                    htmlFor="checkout-ward"
                    className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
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
                    className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-district"
                    className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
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
                    className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="checkout-province"
                    className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
                  >
                    {messages.checkoutProvince}
                  </label>
                  <input
                    id="checkout-province"
                    type="text"
                    required
                    maxLength={100}
                    value={form.province}
                    onChange={(event) => updateField('province', event.target.value)}
                    placeholder={messages.checkoutProvincePlaceholder}
                    className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="checkout-note"
                  className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
                >
                  {messages.checkoutNote}
                </label>
                <textarea
                  id="checkout-note"
                  rows={3}
                  maxLength={500}
                  value={form.note}
                  onChange={(event) => updateField('note', event.target.value)}
                  placeholder={messages.checkoutNotePlaceholder}
                  className="mt-1.5 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
                />
              </div>
            </section>

            <aside className="space-y-5 rounded-2xl border border-neutral-800 bg-neutral-950 p-6 text-white lg:col-span-5 lg:self-start">
              <h2 className="text-lg font-black tracking-wide uppercase">
                {messages.checkoutSummaryHeading}
              </h2>

              {checkout.items.length > 0 && (
                <ul className="divide-y divide-white/10 text-sm">
                  {checkout.items.map((item) => (
                    <li key={item.variant_id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="font-bold text-white">{item.product_name}</p>
                        <p className="text-xs text-neutral-400">
                          {item.sku} × {item.quantity}
                        </p>
                      </div>
                      <p className="shrink-0 font-bold text-neutral-200 tabular-nums">
                        {formatVnd(item.unit_price * item.quantity)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}

              <dl className="space-y-3 border-y border-white/10 py-4 text-sm">
                <div className="flex items-center justify-between">
                  <dt className="text-neutral-400">{messages.checkoutSubtotal}</dt>
                  <dd className="font-bold tabular-nums">{formatVnd(checkout.quote.subtotal)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-neutral-400">{messages.checkoutShippingFee}</dt>
                  <dd data-testid="checkout-shipping-fee" className="font-bold tabular-nums">
                    {checkout.quote.shipping_fee === 0
                      ? messages.checkoutFreeShipping
                      : formatVnd(checkout.quote.shipping_fee)}
                  </dd>
                </div>
                <div className="flex items-center justify-between pt-2 text-base">
                  <dt className="font-bold text-white">{messages.checkoutTotal}</dt>
                  <dd
                    data-testid="checkout-total"
                    className="text-xl font-black text-orange-400 tabular-nums"
                  >
                    {formatVnd(checkout.quote.total)}
                  </dd>
                </div>
              </dl>

              <button
                type="submit"
                disabled={checkout.isSubmitting}
                className="w-full rounded-md bg-orange-500 px-5 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-neutral-700 disabled:text-neutral-400"
              >
                {checkout.isSubmitting ? messages.checkoutSubmitting : messages.checkoutSubmit}
              </button>

              <Link
                to="/cart"
                className="block text-center text-xs font-bold tracking-wider text-neutral-300 uppercase hover:text-orange-400"
              >
                ← {messages.checkoutBackToCart}
              </Link>
            </aside>
          </div>
        </form>
      )}
    </div>
  )
}
