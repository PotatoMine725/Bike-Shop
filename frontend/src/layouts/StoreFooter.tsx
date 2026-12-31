import { Link } from 'react-router-dom'

import { messages } from '@/lib/messages'

const footerLinkClass =
  'text-sm text-neutral-400 transition-colors hover:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500'

const POLICY_ITEMS: ReadonlyArray<{ label: string; to?: string }> = [
  { label: messages.footerPolicyWarranty },
  { label: messages.footerPolicyReturn },
  { label: messages.footerPolicyShipping },
  { label: messages.footerPolicyPayment },
  { label: messages.footerPolicyPrivacy, to: '/privacy' },
  { label: messages.termsOfService.title, to: '/terms' },
  { label: messages.dataDeletion.title, to: '/data-deletion' },
]

export function StoreFooter() {
  const telHref = `tel:${messages.footerHotline.replace(/\s+/g, '')}`
  const mailHref = `mailto:${messages.footerEmail}`
  const mapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(messages.footerAddress)}`

  return (
    <footer data-store-footer="" className="border-t border-white/10 bg-neutral-950 text-neutral-300">
      <div className="h-1 w-full bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500" />
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8 sm:py-12">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-12">
          {/* Brand + Description + Social Icons */}
          <div className="col-span-2 space-y-4 lg:col-span-3">
            <Link
              to="/"
              onClick={() => window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-2.5 rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-500"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 40 26"
                className="h-6 w-9 shrink-0 text-orange-500"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="8" cy="18" r="6.5" />
                <circle cx="32" cy="18" r="6.5" />
                <path d="M8 18 16 8h12L20 18H8Zm12 0L14 4m-3 0h6m15 14L26 2h5" />
              </svg>
              <span className="text-lg leading-none font-black tracking-wider text-white uppercase italic">
                {messages.appName}
              </span>
            </Link>

            <p className="text-sm leading-relaxed text-neutral-400">{messages.footerDescription}</p>

            {/* Social channel badges */}
            <div className="flex items-center gap-2.5 pt-1">
              <a
                href="https://facebook.com"
                target="_blank"
                rel="noreferrer"
                aria-label="Facebook Bike Shop"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-300 transition-colors hover:border-orange-500 hover:bg-orange-500 hover:text-white"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                  <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.514c-1.491 0-1.956.93-1.956 1.886v2.268h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z" />
                </svg>
              </a>
              <a
                href="https://zalo.me"
                target="_blank"
                rel="noreferrer"
                aria-label="Zalo Bike Shop"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-[11px] font-black tracking-tight text-neutral-300 transition-colors hover:border-orange-500 hover:bg-orange-500 hover:text-white"
              >
                Zalo
              </a>
              <a
                href="https://youtube.com"
                target="_blank"
                rel="noreferrer"
                aria-label="YouTube Bike Shop"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-neutral-300 transition-colors hover:border-orange-500 hover:bg-orange-500 hover:text-white"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                  <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z" />
                </svg>
              </a>
            </div>
          </div>

          {/* Explore */}
          <div className="lg:col-span-2">
            <h2 className="text-xs font-bold tracking-widest text-white uppercase">
              {messages.footerExplore}
            </h2>
            <ul className="mt-4 space-y-2.5">
              <li>
                <Link to="/products" className={footerLinkClass}>
                  {messages.footerAllProducts}
                </Link>
              </li>
              <li>
                <Link to="/products?category=xe-dap" className={footerLinkClass}>
                  {messages.footerBikes}
                </Link>
              </li>
              <li>
                <Link to="/products?category=phu-kien" className={footerLinkClass}>
                  {messages.footerAccessories}
                </Link>
              </li>
              <li>
                <Link to="/compare" className={footerLinkClass}>
                  {messages.compareTitle}
                </Link>
              </li>
            </ul>
          </div>

          {/* Policies */}
          <div className="lg:col-span-2">
            <h2 className="text-xs font-bold tracking-widest text-white uppercase">
              {messages.footerPolicies}
            </h2>
            <ul className="mt-4 space-y-2.5">
              {POLICY_ITEMS.map((policy) => (
                <li key={policy.label} className="text-sm text-neutral-400">
                  {policy.to ? (
                    <Link to={policy.to} className={footerLinkClass}>
                      {policy.label}
                    </Link>
                  ) : (
                    policy.label
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Account */}
          <div className="col-span-2 sm:col-span-1 lg:col-span-2">
            <h2 className="text-xs font-bold tracking-widest text-white uppercase">
              {messages.footerAccount}
            </h2>
            <ul className="mt-4 space-y-2.5">
              <li>
                <Link to="/account" className={footerLinkClass}>
                  {messages.account}
                </Link>
              </li>
              <li>
                <Link to="/account/orders" className={footerLinkClass}>
                  {messages.orders}
                </Link>
              </li>
              <li>
                <Link to="/register" className={footerLinkClass}>
                  {messages.register}
                </Link>
              </li>
              <li>
                <Link to="/forgot-password" className={footerLinkClass}>
                  {messages.forgotPassword}
                </Link>
              </li>
            </ul>
          </div>

          {/* Customer Support with icons and clickable actions */}
          <div className="col-span-2 sm:col-span-1 lg:col-span-3">
            <h2 className="text-xs font-bold tracking-widest text-white uppercase">
              {messages.footerSupport}
            </h2>
            <div className="mt-4 space-y-2.5 text-sm text-neutral-400">
              <p className="text-xs tracking-wide text-neutral-400 uppercase">
                {messages.footerHotlineLabel}
              </p>
              <a
                href={telHref}
                className="inline-flex items-center gap-2 text-lg font-bold tracking-wide tabular-nums text-orange-400 transition-colors hover:text-orange-300"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-4 w-4 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92Z" />
                </svg>
                <span>{messages.footerHotline}</span>
              </a>

              <a
                href={mailHref}
                className="flex items-center gap-2 transition-colors hover:text-orange-400"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-4 w-4 shrink-0 text-neutral-500"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="20" height="16" x="2" y="4" rx="2" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
                <span>{messages.footerEmail}</span>
              </a>

              <p className="flex items-center gap-2">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-4 w-4 shrink-0 text-neutral-500"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 6v6l4 2" />
                </svg>
                <span>{messages.footerHours}</span>
              </p>

              <a
                href={mapHref}
                target="_blank"
                rel="noreferrer"
                className="flex items-start gap-2 transition-colors hover:text-orange-400"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span>{messages.footerAddress}</span>
              </a>
            </div>
          </div>
        </div>

        {/* Bottom Copyright + Supported Payment Badges */}
        <div className="mt-10 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 pb-14 text-xs text-neutral-400 sm:flex-row sm:items-center sm:pb-0">
          <p>{messages.footerCopyright}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-neutral-500">
              {messages.footerPaymentMethodsLabel}:
            </span>
            {['Stripe', 'VISA', 'Mastercard'].map((method) => (
              <span
                key={method}
                className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-extrabold tracking-wider text-neutral-200"
              >
                {method}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  )
}
