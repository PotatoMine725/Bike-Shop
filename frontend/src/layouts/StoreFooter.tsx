import { Link } from 'react-router-dom'

import { messages } from '@/lib/messages'

const footerLinkClass =
  'text-sm text-neutral-400 transition-colors hover:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500'

export function StoreFooter() {
  return (
    <footer className="border-t border-white/10 bg-neutral-950 text-neutral-300">
      <div className="h-1 w-full bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500" />
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <p className="text-lg font-black tracking-wider text-white uppercase italic">
              {messages.appName}
            </p>
            <p className="text-sm leading-relaxed text-neutral-400">{messages.footerDescription}</p>
          </div>

          <div>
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
            </ul>
          </div>

          <div>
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

          <div>
            <h2 className="text-xs font-bold tracking-widest text-white uppercase">
              {messages.footerSupport}
            </h2>
            <div className="mt-4 space-y-2 text-sm text-neutral-400">
              <p className="text-xs tracking-wide text-neutral-400 uppercase">
                {messages.footerHotlineLabel}
              </p>
              <p className="text-lg font-bold tracking-wide text-orange-400">
                {messages.footerHotline}
              </p>
              <p>{messages.footerEmail}</p>
              <p>{messages.footerHours}</p>
              <p>{messages.footerAddress}</p>
            </div>
          </div>
        </div>

        <div className="mt-10 border-t border-white/10 pt-6 pb-14 text-xs text-neutral-400 sm:pb-0">
          <p>{messages.footerCopyright}</p>
        </div>
      </div>
    </footer>
  )
}
