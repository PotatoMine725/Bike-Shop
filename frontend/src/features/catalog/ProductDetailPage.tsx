import { useState, useSyncExternalStore } from 'react'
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
import { useProductDetail } from '@/features/catalog/useProductDetail'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'

function BikeDetailPlaceholder() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 130"
      className="h-44 w-72 text-neutral-400 sm:h-56 sm:w-96"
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

  const parsedHeight = Number(heightDraft)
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
        await addServerCartItem(selectedVariant.id, effectiveQuantity)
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
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100 p-6">
            {selectedImageUrl ? (
              <img
                src={selectedImageUrl}
                alt={product.name}
                className="h-full w-full object-contain"
              />
            ) : (
              <BikeDetailPlaceholder />
            )}
          </div>

          {product.images.length > 1 && (
            <div className="flex flex-wrap gap-3">
              {product.images.map((image, idx) => (
                <button
                  key={`${image.url}-${idx}`}
                  type="button"
                  onClick={() => setSelectedImageUrl(image.url)}
                  className={`h-16 w-20 overflow-hidden rounded-lg border p-1 transition-colors ${
                    selectedImageUrl === image.url
                      ? 'border-orange-500 ring-2 ring-orange-500/30'
                      : 'border-neutral-200 hover:border-neutral-400'
                  }`}
                >
                  <img
                    src={image.url}
                    alt={`${product.name} ${idx + 1}`}
                    className="h-full w-full object-contain"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-6 lg:col-span-6">
          <div>
            <p className="text-xs font-bold tracking-widest text-orange-600 uppercase">
              {product.brand} · {product.category}
            </p>
            <h2 className="mt-1 text-3xl font-black tracking-tight text-neutral-950 sm:text-4xl">
              {product.name}
            </h2>
            {product.avg_rating !== null && (
              <p className="mt-2 text-sm font-semibold text-neutral-600">
                ★ {product.avg_rating.toFixed(1)} / 5.0
              </p>
            )}
          </div>

          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-5">
            {selectedVariant ? (
              <>
                <div className="flex flex-wrap items-baseline gap-3">
                  <p className="text-3xl font-black text-orange-600">
                    {formatVnd(selectedVariant.price)}
                  </p>
                  {selectedVariant.compare_at_price !== null &&
                    selectedVariant.compare_at_price > selectedVariant.price && (
                      <p className="text-base font-medium text-neutral-400 line-through">
                        {formatVnd(selectedVariant.compare_at_price)}
                      </p>
                    )}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-4 text-xs font-semibold text-neutral-600">
                  <span>
                    {messages.skuLabel}:{' '}
                    <strong className="font-mono text-neutral-900">{selectedVariant.sku}</strong>
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 uppercase ${
                      selectedVariant.stock > 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-700'
                    }`}
                  >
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

          <p className="text-sm leading-relaxed text-neutral-700">{product.description}</p>

          {colors.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold tracking-wider text-neutral-700 uppercase">
                {messages.selectColor}
              </p>
              <div className="flex flex-wrap gap-2">
                {colors.map((color) => {
                  const active = color === selectedColor
                  return (
                    <button
                      key={color}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectColor(color)}
                      className={`rounded-md border px-4 py-2 text-sm font-semibold transition-colors ${
                        active
                          ? 'border-orange-500 bg-neutral-950 text-white'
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
            <div className="space-y-2">
              <p className="text-xs font-bold tracking-wider text-neutral-700 uppercase">
                {messages.selectSize}
              </p>
              <div className="flex flex-wrap gap-2">
                {sizes.map((size) => {
                  const active = size === selectedSize
                  return (
                    <button
                      key={size}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectSize(size)}
                      className={`min-w-12 rounded-md border px-4 py-2 text-sm font-bold transition-colors ${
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

          {selectedVariant && selectedVariant.stock === 0 && (
            <p className="rounded-md bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700">
              {messages.variantOutOfStock}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <div className="inline-flex items-center rounded-md border border-neutral-300">
              <button
                type="button"
                aria-label={messages.decreaseQuantity}
                disabled={!canAddToCart || effectiveQuantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="px-3 py-2.5 text-base font-bold text-neutral-700 hover:text-orange-600 disabled:opacity-40"
              >
                −
              </button>
              <span
                aria-label={messages.quantityLabel}
                className="min-w-10 text-center text-sm font-bold text-neutral-900"
              >
                {effectiveQuantity}
              </span>
              <button
                type="button"
                aria-label={messages.increaseQuantity}
                disabled={!canAddToCart || effectiveQuantity >= maxQuantity}
                onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                className="px-3 py-2.5 text-base font-bold text-neutral-700 hover:text-orange-600 disabled:opacity-40"
              >
                +
              </button>
            </div>

            <button
              type="button"
              disabled={!canAddToCart}
              onClick={() => void handleAddToCart()}
              className="flex-1 rounded-md bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:bg-neutral-300 disabled:text-neutral-600"
            >
              {adding ? messages.addingToCart : messages.addToCart}
            </button>
          </div>

          {addError && (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            >
              {addError}
            </p>
          )}

          {addedFeedback && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              <span className="font-medium">{messages.addedToCartSuccess}</span>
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

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section className="rounded-xl border border-neutral-200 bg-white p-6 lg:col-span-7">
          <h3 className="text-lg font-black tracking-wide text-neutral-950 uppercase">
            {messages.specsHeading}
          </h3>
          <dl className="mt-4 divide-y divide-neutral-100">
            {specEntries.map(([label, value]) => (
              <div key={label} className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-3">
                <dt className="text-sm font-semibold text-neutral-500">{label}</dt>
                <dd className="text-sm font-medium text-neutral-900 sm:col-span-2">
                  {String(value)}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-xl border border-neutral-800 bg-neutral-950 p-6 text-white lg:col-span-5">
          <h3 className="text-lg font-black tracking-wide text-orange-400 uppercase">
            {messages.sizeGuideHeading}
          </h3>
          <div className="mt-4 space-y-3">
            <label
              htmlFor="height-cm-input"
              className="block text-xs font-bold tracking-wider text-neutral-300 uppercase"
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
              className="w-full rounded-md border border-white/20 bg-neutral-900 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none"
            />
            <p data-testid="size-recommendation" className="text-sm font-bold text-orange-400">
              {recommendedSize
                ? `${messages.sizeRecommendationPrefix} ${recommendedSize}`
                : messages.heightInputHint}
            </p>
          </div>

          <table className="mt-5 w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/15 text-neutral-400 uppercase">
                <th className="py-2">{messages.sizeGuideColSize}</th>
                <th className="py-2">{messages.sizeGuideColHeight}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {FRAME_SIZE_GUIDE.map((row) => (
                <tr
                  key={row.size}
                  className={recommendedSize === row.size ? 'bg-orange-500/20 text-orange-300' : ''}
                >
                  <td className="py-2 font-bold">{row.size}</td>
                  <td className="py-2">{row.heightRange}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}

export function ProductDetailPage() {
  const { slug } = useParams()
  const state = useProductDetail(slug)

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-neutral-950 px-6 py-7 text-white sm:px-10">
        <div>
          <Link
            to="/products"
            className="text-xs font-bold tracking-widest text-orange-400 uppercase hover:text-orange-300"
          >
            ← {messages.backToProducts}
          </Link>
          <h1 className="mt-2 text-2xl font-black tracking-tight uppercase italic sm:text-3xl">
            {messages.productDetail}
          </h1>
        </div>
      </section>

      {state.status === 'loading' && (
        <div className="space-y-4">
          <p role="status" className="text-sm font-medium text-neutral-600">
            {messages.productDetailLoading}
          </p>
          <div className="h-96 animate-pulse rounded-2xl bg-neutral-100" aria-hidden="true" />
        </div>
      )}

      {state.status === 'not_found' && (
        <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
          <p className="text-base font-semibold text-neutral-800">
            {messages.productDetailNotFound}
          </p>
          <Link
            to="/products"
            className="mt-4 inline-flex rounded-md bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
          >
            {messages.backToProducts}
          </Link>
        </div>
      )}

      {state.status === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-6 text-red-800"
        >
          <p className="text-sm font-medium">
            {state.errorMessage ?? messages.productDetailLoadError}
          </p>
          <button
            type="button"
            onClick={state.retry}
            className="rounded-md bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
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
