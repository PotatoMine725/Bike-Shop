import { Link } from 'react-router-dom'

import { useHomeCatalog } from '@/features/catalog/useHomeCatalog'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'

function BikeIllustration({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 130"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="52" cy="92" r="30" />
      <circle cx="168" cy="92" r="30" />
      <circle cx="52" cy="92" r="6" />
      <circle cx="168" cy="92" r="6" />
      <path d="M52 92 94 42h56l-44 50H52Z" />
      <path d="M106 92 84 26m-14 0h28" />
      <path d="M168 92 142 20h22" />
    </svg>
  )
}

const facilities = [
  {
    title: messages.homeFeatureShippingTitle,
    description: messages.homeFeatureShippingDesc,
    badge: '01',
  },
  {
    title: messages.homeFeatureWarrantyTitle,
    description: messages.homeFeatureWarrantyDesc,
    badge: '02',
  },
  {
    title: messages.homeFeatureSizeTitle,
    description: messages.homeFeatureSizeDesc,
    badge: '03',
  },
] as const

export function HomePage() {
  const { status, categories, products, errorMessage, retry } = useHomeCatalog()

  return (
    <div className="space-y-16">
      <section className="relative overflow-hidden rounded-2xl bg-neutral-950 text-white shadow-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-2/5 bg-gradient-to-br from-orange-500 to-orange-600 lg:block"
        />
        <div className="relative grid grid-cols-1 items-center gap-10 px-6 py-12 sm:px-10 sm:py-16 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <p className="inline-block rounded bg-orange-500/15 px-3 py-1 text-xs font-bold tracking-widest text-orange-400 uppercase">
              {messages.homeHeroEyebrow}
            </p>
            <h1 className="text-4xl font-black tracking-tight text-white uppercase italic sm:text-6xl">
              {messages.appName}
            </h1>
            <p className="text-lg font-semibold text-orange-400 sm:text-xl">{messages.tagline}</p>
            <p className="max-w-xl text-sm leading-relaxed text-neutral-300 sm:text-base">
              {messages.homeHeroSubtitle}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/products"
                className="inline-flex items-center justify-center rounded-md bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400"
              >
                {messages.homePrimaryCta}
              </Link>
              <Link
                to="/products?category=mtb"
                className="inline-flex items-center justify-center rounded-md border border-white/25 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:border-orange-400 hover:text-orange-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400"
              >
                {messages.homeSecondaryCta}
              </Link>
            </div>
          </div>

          <div className="flex items-center justify-center lg:col-span-5">
            <div className="flex w-full max-w-sm flex-col items-center justify-center rounded-xl border border-white/15 bg-neutral-900/90 p-8 shadow-2xl backdrop-blur">
              <BikeIllustration className="h-36 w-full text-orange-400 sm:h-44" />
              <div className="mt-6 grid w-full grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center text-xs">
                <div>
                  <p className="font-black text-white">{messages.homeHeroStatMaterialValue}</p>
                  <p className="text-neutral-400">{messages.homeHeroStatMaterialLabel}</p>
                </div>
                <div>
                  <p className="font-black text-orange-400">{messages.homeHeroStatQualityValue}</p>
                  <p className="text-neutral-400">{messages.homeHeroStatQualityLabel}</p>
                </div>
                <div>
                  <p className="font-black text-white">{messages.homeHeroStatSupportValue}</p>
                  <p className="text-neutral-400">{messages.homeHeroStatSupportLabel}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section aria-label={messages.homeFacilitiesLabel} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {facilities.map((item) => (
          <div
            key={item.badge}
            className="rounded-xl border border-neutral-200 bg-neutral-50 p-6 transition-colors hover:border-orange-500/50"
          >
            <span className="text-xs font-black tracking-widest text-orange-500">{item.badge}</span>
            <h2 className="mt-2 text-base font-bold text-neutral-900">{item.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">{item.description}</p>
          </div>
        ))}
      </section>

      {categories.length > 0 && (
        <section aria-label={messages.homeCategoriesTitle} className="space-y-6">
          <div>
            <p className="text-xs font-bold tracking-widest text-orange-500 uppercase">
              {messages.homeCategoriesEyebrow}
            </p>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-neutral-950 uppercase sm:text-3xl">
              {messages.homeCategoriesTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((category) => (
              <Link
                key={category.slug}
                to={`/products?category=${encodeURIComponent(category.slug)}`}
                className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950 p-6 text-white transition-all hover:-translate-y-0.5 hover:border-orange-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
              >
                <div className="flex items-center justify-between">
                  <span className="h-1 w-10 bg-orange-500 transition-all group-hover:w-16" />
                  <BikeIllustration className="h-10 w-16 text-white/20 transition-colors group-hover:text-orange-500/70" />
                </div>
                <div className="mt-8">
                  <h3 className="text-lg font-extrabold tracking-wide uppercase">
                    {category.name}
                  </h3>
                  <span className="mt-2 inline-flex items-center text-xs font-bold tracking-wider text-orange-400 uppercase group-hover:text-orange-300">
                    {messages.homeCategoriesAction} →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold tracking-widest text-orange-500 uppercase">
              {messages.homeFeaturedEyebrow}
            </p>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-neutral-950 uppercase sm:text-3xl">
              {messages.homeFeaturedTitle}
            </h2>
          </div>
          <Link
            to="/products"
            className="text-sm font-bold tracking-wide text-orange-600 uppercase underline-offset-4 hover:text-orange-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
          >
            {messages.homeViewAllProducts} →
          </Link>
        </div>

        {status === 'loading' && (
          <div className="space-y-4">
            <p role="status" className="text-sm font-medium text-neutral-600">
              {messages.homeLoadingProducts}
            </p>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-72 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100"
                />
              ))}
            </div>
          </div>
        )}

        {status === 'error' && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-6 text-red-800"
          >
            <p className="text-sm font-medium">{errorMessage ?? messages.homeLoadError}</p>
            <button
              type="button"
              onClick={retry}
              className="rounded-md bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
            >
              {messages.retry}
            </button>
          </div>
        )}

        {status === 'success' && products.length === 0 && (
          <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
            <p className="text-sm font-medium text-neutral-600">{messages.homeEmptyProducts}</p>
            <Link
              to="/products"
              className="mt-4 inline-flex rounded-md bg-neutral-950 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
            >
              {messages.homeViewAllProducts}
            </Link>
          </div>
        )}

        {status === 'success' && products.length > 0 && (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <Link
                key={product.id}
                to={`/products/${product.slug}`}
                className="group flex flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white transition-all hover:-translate-y-0.5 hover:border-orange-500 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
              >
                <div className="relative flex h-48 items-center justify-center bg-neutral-100 p-6">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <BikeIllustration className="h-28 w-44 text-neutral-400 transition-colors group-hover:text-orange-500" />
                  )}
                  <span
                    className={`absolute top-3 right-3 rounded px-2.5 py-1 text-xs font-bold uppercase ${
                      product.in_stock
                        ? 'bg-neutral-950 text-white'
                        : 'bg-neutral-300 text-neutral-700'
                    }`}
                  >
                    {product.in_stock ? messages.inStock : messages.outOfStock}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <p className="text-xs font-bold tracking-wider text-neutral-500 uppercase">
                      {product.brand} · {product.category}
                    </p>
                    <h3 className="mt-1 text-base font-extrabold text-neutral-950 group-hover:text-orange-600">
                      {product.name}
                    </h3>
                  </div>
                  <p className="mt-4 text-lg font-black text-orange-600">
                    {formatVnd(product.min_price)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-wrap items-center justify-between gap-6 rounded-2xl bg-gradient-to-r from-orange-600 to-orange-500 px-6 py-10 text-white sm:px-10">
        <div className="max-w-xl space-y-2">
          <h2 className="text-2xl font-black tracking-tight uppercase sm:text-3xl">
            {messages.homePromoTitle}
          </h2>
          <p className="text-sm text-orange-50 sm:text-base">{messages.homePromoSubtitle}</p>
        </div>
        <Link
          to="/products"
          className="inline-flex items-center justify-center rounded-md bg-neutral-950 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {messages.homePromoCta}
        </Link>
      </section>
    </div>
  )
}
