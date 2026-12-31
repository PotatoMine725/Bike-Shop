import { QueryClientContext } from '@tanstack/react-query'
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useParams } from 'react-router-dom'

import { isMockApiEnabled } from '@/api/dataMode'
import { getAccessToken, subscribeToAuthChanges } from '@/features/auth/session'
import {
  addServerCartItem,
  addVariantToGuestCart,
  FRAME_SIZE_GUIDE,
  recommendFrameSize,
  type ProductDetailData,
  type ProductVariant,
} from '@/features/catalog/productDetailData'
import { ProductReviewsSection } from '@/features/catalog/ProductReviewsSection'
import { useProductDetail } from '@/features/catalog/useProductDetail'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'
import { formatProductImageUrl } from '@/lib/productImage'

function BikeDetailPlaceholder() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 130"
      className="h-44 w-72 text-neutral-300 sm:h-56 sm:w-96"
      fill="none"
      stroke="currentColor"
      strokeWidth="4.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="52" cy="92" r="30" />
      <circle cx="168" cy="92" r="30" />
      <path d="M52 92 94 42h56l-44 50H52Zm54 0L84 26m-14 0h28m70 66-26-72h22" />
    </svg>
  )
}

function uniqueValues(variants: ProductVariant[], key: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const variant of variants) {
    const value = variant.attributes[key]
    if (value && !seen.has(value)) {
      seen.add(value)
      result.push(value)
    }
  }
  return result
}

function ProductDetailContent({ product }: { product: ProductDetailData }) {
  const queryClient = useContext(QueryClientContext)
  const accessToken = useSyncExternalStore(subscribeToAuthChanges, getAccessToken, () => null)
  const colors = uniqueValues(product.variants, 'color')
  const sizes = uniqueValues(product.variants, 'size')
  const defaultVariant = product.variants[0] ?? null

  const [selectedColor, setSelectedColor] = useState(defaultVariant?.attributes.color ?? '')
  const [selectedSize, setSelectedSize] = useState(defaultVariant?.attributes.size ?? '')
  const [quantity, setQuantity] = useState(1)
  const [heightDraft, setHeightDraft] = useState('170')
  const [adding, setAdding] = useState(false)
  const [addedFeedback, setAddedFeedback] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [showStickyBuyBar, setShowStickyBuyBar] = useState(false)
  const buyCtaRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = buyCtaRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        setShowStickyBuyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0)
      },
      { threshold: 0 },
    )
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    document.documentElement.style.setProperty(
      '--mobile-fab-offset',
      showStickyBuyBar ? '4.75rem' : '0px',
    )
    return () => {
      document.documentElement.style.removeProperty('--mobile-fab-offset')
    }
  }, [showStickyBuyBar])
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(
    product.images[0]?.url ?? product.image_url,
  )

  const selectedVariant =
    product.variants.find(
      (variant) =>
        (!selectedColor || variant.attributes.color === selectedColor) &&
        (!selectedSize || variant.attributes.size === selectedSize),
    ) ?? null

  const maxQuantity = selectedVariant ? Math.min(selectedVariant.stock, 99) : 0
  const effectiveQuantity = maxQuantity > 0 ? Math.min(quantity, maxQuantity) : 1
  const canAddToCart = Boolean(selectedVariant && selectedVariant.stock > 0 && !adding)

  const discountPercent =
    selectedVariant &&
    selectedVariant.compare_at_price !== null &&
    selectedVariant.compare_at_price > selectedVariant.price
      ? Math.round(
          ((selectedVariant.compare_at_price - selectedVariant.price) /
            selectedVariant.compare_at_price) *
            100,
        )
      : null

  const parsedHeight = Number(heightDraft)
  const clampedSliderHeight = Number.isFinite(parsedHeight)
    ? Math.min(200, Math.max(150, Math.round(parsedHeight)))
    : 170
  const recommendedSize = heightDraft.trim() ? recommendFrameSize(parsedHeight) : null

  function handleSelectColor(color: string) {
    setSelectedColor(color)
    setQuantity(1)
    setAddedFeedback(false)
    setAddError(null)
  }

  function handleSelectSize(size: string) {
    setSelectedSize(size)
    setQuantity(1)
    setAddedFeedback(false)
    setAddError(null)
  }

  async function handleAddToCart() {
    if (!selectedVariant || selectedVariant.stock <= 0 || adding) return
    setAddedFeedback(false)
    setAddError(null)

    if (accessToken && !isMockApiEnabled()) {
      setAdding(true)
      try {
        const updatedCart = await addServerCartItem(selectedVariant.id, effectiveQuantity)
        if (updatedCart && typeof updatedCart.total_quantity === 'number') {
          queryClient?.setQueryData(['cart', accessToken], updatedCart)
        } else {
          void queryClient?.invalidateQueries({ queryKey: ['cart'] })
        }
        setAddedFeedback(true)
      } catch (reason) {
        setAddError(reason instanceof Error ? reason.message : messages.addToCartFailure)
      } finally {
        setAdding(false)
      }
      return
    }

    const outcome = addVariantToGuestCart(product, selectedVariant, effectiveQuantity)
    if (outcome === 'added') {
      setAddedFeedback(true)
    } else {
      setAddError(messages.addToCartLimitReached)
    }
  }

  const specEntries = Object.entries(product.specs)

  return (
    <div className="space-y-12">
      {/* Main 2-Column Showroom Layout */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Left: Sticky Photo Gallery */}
        <div className="space-y-4 lg:sticky lg:top-24 lg:col-span-7 lg:self-start">
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-neutral-200/90 bg-white">
            {selectedImageUrl ? (
              <img
                key={selectedImageUrl}
                src={formatProductImageUrl(selectedImageUrl, { aspectRatio: '4:3', width: 960 })}
                alt={product.name}
                width={960}
                height={720}
                {...({ fetchpriority: 'high' } as Record<string, string>)}
                className="media-fade-enter h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center p-6">
                <BikeDetailPlaceholder />
              </div>
            )}

            {discountPercent !== null && discountPercent > 0 && (
              <span className="absolute top-4 left-4 rounded-md bg-orange-500 px-3 py-1 text-xs font-black tracking-wide text-white shadow-xs">
                -{discountPercent}%
              </span>
            )}
          </div>

          {product.images.length > 1 && (
            <div className="flex flex-wrap gap-3">
              {product.images.map((image, idx) => (
                <button
                  key={`${image.url}-${idx}`}
                  type="button"
                  onClick={() => setSelectedImageUrl(image.url)}
                  className={`h-20 w-24 overflow-hidden rounded-xl border-2 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                    selectedImageUrl === image.url
                      ? 'border-orange-500 shadow-sm'
                      : 'border-neutral-200 opacity-75 hover:border-neutral-400 hover:opacity-100'
                  }`}
                >
                  <img
                    src={formatProductImageUrl(image.url, { aspectRatio: '4:3', width: 240 })}
                    alt={`${product.name} ${idx + 1}`}
                    loading="lazy"
                    className="h-full w-full bg-white object-contain"
                  />
                </button>
              ))}
            </div>
          )}

          {/* Compact Service Trust Strip */}
          <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-3">
            {[
              messages.productDetailTrustShip,
              messages.productDetailTrustWarranty,
              messages.productDetailTrustInspect,
            ].map((label) => (
              <div
                key={label}
                className="flex items-center gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50 px-3.5 py-2.5 text-xs font-semibold text-neutral-700"
              >
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-orange-500" />
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Buy Box & Variant Controls */}
        <div className="space-y-6 lg:col-span-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-neutral-950 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white">
                {product.brand}
              </span>
              <span className="text-xs font-semibold text-neutral-500">{product.category}</span>
              {product.avg_rating !== null && (
                <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700 ring-1 ring-amber-200/70">
                  ★ {product.avg_rating.toFixed(1)}
                </span>
              )}
            </div>

            <h2 className="mt-3 text-3xl font-black tracking-tight text-neutral-950 sm:text-4xl">
              {product.name}
            </h2>
          </div>

          <div className="rounded-2xl border border-neutral-200/90 bg-neutral-50 p-5">
            {selectedVariant ? (
              <>
                <div className="flex flex-wrap items-baseline gap-3">
                  <p className="text-3xl font-black tabular-nums text-orange-600">
                    {formatVnd(selectedVariant.price)}
                  </p>
                  {selectedVariant.compare_at_price !== null &&
                    selectedVariant.compare_at_price > selectedVariant.price && (
                      <p className="text-base font-medium tabular-nums text-neutral-400 line-through">
                        {formatVnd(selectedVariant.compare_at_price)}
                      </p>
                    )}
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200/80 pt-3 text-xs font-semibold text-neutral-600">
                  <span>
                    {messages.skuLabel}:{' '}
                    <strong className="font-mono text-neutral-950">{selectedVariant.sku}</strong>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-bold ${
                      selectedVariant.stock > 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-700'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        selectedVariant.stock > 0 ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                    {selectedVariant.stock > 0
                      ? `${messages.inStock} (${selectedVariant.stock})`
                      : messages.outOfStock}
                  </span>
                </div>
              </>
            ) : (
              <p className="text-sm font-medium text-red-700">{messages.variantUnavailable}</p>
            )}
          </div>

          <p className="text-sm leading-relaxed text-neutral-600">{product.description}</p>

          {colors.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-neutral-700">{messages.selectColor}</p>
              <div className="flex flex-wrap gap-2">
                {colors.map((color) => {
                  const active = color === selectedColor
                  return (
                    <button
                      key={color}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectColor(color)}
                      className={`min-h-11 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                        active
                          ? 'border-neutral-950 bg-neutral-950 text-white'
                          : 'border-neutral-300 bg-white text-neutral-800 hover:border-orange-500'
                      }`}
                    >
                      {color}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {sizes.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-neutral-700">{messages.selectSize}</p>
              <div className="flex flex-wrap gap-2">
                {sizes.map((size) => {
                  const active = size === selectedSize
                  return (
                    <button
                      key={size}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectSize(size)}
                      className={`min-h-11 min-w-12 rounded-lg border px-4 py-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                        active
                          ? 'border-orange-500 bg-orange-500 text-white'
                          : 'border-neutral-300 bg-white text-neutral-800 hover:border-orange-500'
                      }`}
                    >
                      {size}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div ref={buyCtaRef} className="flex flex-wrap items-center gap-3 pt-1">
            <div className="inline-flex items-center rounded-lg border border-neutral-300 bg-neutral-50">
              <button
                type="button"
                aria-label={messages.decreaseQuantity}
                disabled={!canAddToCart || effectiveQuantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="flex h-11 w-10 items-center justify-center text-base font-bold text-neutral-700 transition-colors hover:text-orange-600 disabled:opacity-35"
              >
                −
              </button>
              <span
                aria-label={messages.quantityLabel}
                className="min-w-10 text-center text-sm font-extrabold tabular-nums text-neutral-950"
              >
                {effectiveQuantity}
              </span>
              <button
                type="button"
                aria-label={messages.increaseQuantity}
                disabled={!canAddToCart || effectiveQuantity >= maxQuantity}
                onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                className="flex h-11 w-10 items-center justify-center text-base font-bold text-neutral-700 transition-colors hover:text-orange-600 disabled:opacity-35"
              >
                +
              </button>
            </div>

            <button
              type="button"
              disabled={!canAddToCart}
              onClick={() => void handleAddToCart()}
              className="cta-light-sweep flex-1 rounded-lg bg-orange-500 px-6 py-3.5 text-sm font-bold tracking-wide text-white uppercase transition-all hover:bg-orange-600 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-500 disabled:active:scale-100"
            >
              {adding ? messages.addingToCart : messages.addToCart}
            </button>
          </div>

          <div className="min-h-12">
            {selectedVariant && selectedVariant.stock === 0 && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
                {messages.variantOutOfStock}
              </p>
            )}

            {addError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
              >
                {addError}
              </p>
            )}

            {addedFeedback && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm text-emerald-900"
              >
                <span className="font-semibold">{messages.addedToCartSuccess}</span>
                <Link
                  to="/cart"
                  className="font-bold text-orange-600 underline underline-offset-4 hover:text-orange-700"
                >
                  {messages.viewCart}
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Specs Table + Interactive Frame Size Guide */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="rounded-2xl border border-neutral-200/90 bg-white p-6 shadow-xs sm:p-8 lg:col-span-7">
          <h3 className="text-lg font-black tracking-tight text-neutral-950 uppercase">
            {messages.specsHeading}
          </h3>
          <dl className="mt-5 divide-y divide-neutral-100">
            {specEntries.map(([label, value], idx) => (
              <div
                key={label}
                className={`grid grid-cols-1 gap-1 px-3 py-3.5 sm:grid-cols-3 ${
                  idx % 2 === 0 ? 'bg-neutral-50/70' : 'bg-white'
                }`}
              >
                <dt className="text-sm font-semibold text-neutral-500">{label}</dt>
                <dd className="text-sm font-bold text-neutral-950 sm:col-span-2">
                  {String(value)}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          data-store-light-card=""
          className="rounded-2xl border border-neutral-800 bg-neutral-950 p-6 text-white shadow-lg sm:p-8 lg:col-span-5"
        >
          <h3 className="text-lg font-black tracking-tight text-orange-400 uppercase">
            {messages.sizeGuideHeading}
          </h3>

          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor="height-cm-input"
                className="block text-xs font-semibold text-neutral-300"
              >
                {messages.heightInputLabel}
              </label>
              <input
                id="height-cm-input"
                type="number"
                min={150}
                max={200}
                value={heightDraft}
                onChange={(event) => setHeightDraft(event.target.value)}
                className="w-20 rounded-lg border border-white/20 bg-neutral-900 px-3 py-1.5 text-center text-sm font-bold tabular-nums text-white [appearance:textfield] focus:border-orange-500 focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
            </div>

            <input
              type="range"
              aria-hidden="true"
              tabIndex={-1}
              min={150}
              max={200}
              value={clampedSliderHeight}
              onChange={(event) => setHeightDraft(event.target.value)}
              className="h-2 w-full cursor-pointer accent-orange-500"
            />

            <p
              data-testid="size-recommendation"
              className="rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-3 text-sm font-bold text-orange-300"
            >
              {recommendedSize
                ? `${messages.sizeRecommendationPrefix} ${recommendedSize}`
                : messages.heightInputHint}
            </p>
          </div>

          <table className="mt-6 w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/15 text-neutral-400 uppercase">
                <th className="px-2 py-2.5">{messages.sizeGuideColSize}</th>
                <th className="px-2 py-2.5">{messages.sizeGuideColHeight}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {FRAME_SIZE_GUIDE.map((row) => (
                <tr
                  key={row.size}
                  className={
                    recommendedSize === row.size
                      ? 'bg-orange-500/20 font-bold text-orange-300'
                      : 'text-neutral-300'
                  }
                >
                  <td className="px-2 py-2.5 font-extrabold">{row.size}</td>
                  <td className="px-2 py-2.5 tabular-nums">{row.heightRange}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <ProductReviewsSection productId={product.id} fallbackAvgRating={product.avg_rating} />

      {showStickyBuyBar && selectedVariant && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.08)] backdrop-blur-md lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-neutral-500">
                {[selectedColor, selectedSize].filter(Boolean).join(' · ') || product.name}
              </p>
              <p className="text-base font-black tabular-nums text-orange-600">
                {formatVnd(selectedVariant.price)}
              </p>
            </div>
            <button
              type="button"
              disabled={!canAddToCart}
              onClick={() => void handleAddToCart()}
              className="min-h-11 shrink-0 rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase shadow-sm transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-500"
            >
              {adding ? messages.addingToCart : messages.addToCart}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function ProductDetailPage() {
  const { slug } = useParams()
  const state = useProductDetail(slug)

  return (
    <div className="space-y-8">
      {/* Full-bleed dark editorial header */}
      <section data-store-banner="" className="relative right-1/2 left-1/2 -mt-10 -mr-[50vw] -ml-[50vw] w-screen overflow-hidden bg-neutral-950 text-white sm:-mt-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 h-1 w-full bg-gradient-to-r from-orange-500 via-orange-500/60 to-transparent"
        />

        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4 px-4 py-8 sm:px-8 sm:py-10">
          <div>
            <Link
              to="/products"
              className="inline-flex items-center gap-1.5 text-xs font-bold tracking-widest text-orange-400 uppercase transition-colors hover:text-orange-300"
            >
              ← {messages.backToProducts}
            </Link>
            <h1 className="mt-2 text-2xl font-black tracking-tight uppercase italic sm:text-3xl">
              {messages.productDetail}
            </h1>
          </div>

          <Link
            to="/compare"
            className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/5 px-4 py-2 text-xs font-bold tracking-wider text-white uppercase transition-colors hover:border-orange-500 hover:bg-orange-500"
          >
            {messages.productDetailCompareCta}
          </Link>
        </div>
      </section>

      {state.status === 'loading' && (
        <div className="space-y-4">
          <p role="status" className="text-sm font-medium text-neutral-600">
            {messages.productDetailLoading}
          </p>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12" aria-hidden="true">
            <div className="aspect-[4/3] animate-pulse rounded-2xl bg-neutral-100 lg:col-span-7" />
            <div className="h-96 animate-pulse rounded-2xl bg-neutral-100 lg:col-span-5" />
          </div>
        </div>
      )}

      {state.status === 'not_found' && (
        <div className="mx-auto max-w-xl rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-14 text-center">
          <p className="text-lg font-bold text-neutral-900">{messages.productDetailNotFound}</p>
          <Link
            to="/products"
            className="mt-6 inline-flex rounded-lg bg-orange-500 px-6 py-3 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
          >
            {messages.backToProducts}
          </Link>
        </div>
      )}

      {state.status === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
        >
          <p className="text-sm font-medium">
            {state.errorMessage ?? messages.productDetailLoadError}
          </p>
          <button
            type="button"
            onClick={state.retry}
            className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
          >
            {messages.retry}
          </button>
        </div>
      )}

      {state.status === 'success' && state.product && (
        <ProductDetailContent key={state.product.slug} product={state.product} />
      )}
    </div>
  )
}
