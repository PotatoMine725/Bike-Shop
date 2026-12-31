import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import {
  type ComparableProductDetail,
  MAX_COMPARE_ITEMS,
  parseCompareSlugs,
} from '@/features/compare/compareApi'
import { useComparableCatalog, useComparedProducts } from '@/features/compare/useCompareBikes'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'
import { formatProductImageUrl } from '@/lib/productImage'

const HERO_BACKDROP_IMAGE =
  'https://images.pexels.com/photos/5807638/pexels-photo-5807638.jpeg?auto=compress&cs=tinysrgb&w=1600'

const SPEC_LABELS: Record<string, string> = {
  frame: messages.compareSpecFrame,
  fork: messages.compareSpecFork,
  drivetrain: messages.compareSpecDrivetrain,
  brakes: messages.compareSpecBrakes,
  weight: messages.compareSpecWeight,
  wheel_size: messages.compareSpecWheelSize,
  tires: messages.compareSpecTires,
  groupset: messages.compareSpecGroupset,
}

function getSpecLabel(key: string): string {
  return SPEC_LABELS[key.toLowerCase()] ?? key.replace(/_/g, ' ')
}

function formatSpecValue(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined || value === '') return messages.compareMissingValue
  if (typeof value === 'boolean') return value ? messages.compareSpecYes : messages.compareSpecNo
  return String(value)
}

function formatFrameSizes(product: ComparableProductDetail): string {
  const sizes = Array.from(
    new Set(
      (product.variants ?? [])
        .map((variant) => variant.attributes?.size)
        .filter((size): size is string => Boolean(size)),
    ),
  )
  return sizes.length > 0 ? sizes.join(', ') : messages.compareMissingValue
}

function BikeThumbPlaceholder() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 130"
      className="h-20 w-32 text-neutral-300"
      fill="none"
      stroke="currentColor"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="52" cy="92" r="30" />
      <circle cx="168" cy="92" r="30" />
      <path d="M52 92 94 42h56l-44 50H52Zm54 0L84 26m-14 0h28m70 66-26-72h22" />
    </svg>
  )
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

interface ComparisonRow {
  key: string
  label: string
  values: string[]
  differs: boolean
}

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [onlyDifferences, setOnlyDifferences] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const pickerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!pickerOpen) return
    function handleOutsideClick(event: MouseEvent) {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setPickerOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setPickerOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [pickerOpen])

  const selectedSlugs = useMemo(
    () => parseCompareSlugs(searchParams.get('slugs')),
    [searchParams],
  )

  const { catalog, isLoading: catalogLoading, isError: catalogError, retry: retryCatalog } =
    useComparableCatalog()
  const {
    products,
    isLoading: detailsLoading,
    isError: detailsError,
    retry: retryDetails,
  } = useComparedProducts(selectedSlugs)

  const availableToAdd = useMemo(
    () => catalog.filter((item) => !selectedSlugs.includes(item.slug)),
    [catalog, selectedSlugs],
  )

  const filteredToAdd = useMemo(() => {
    const query = normalizeSearchText(pickerQuery)
    if (!query) return availableToAdd
    return availableToAdd.filter((item) => {
      const haystack = normalizeSearchText(`${item.name} ${item.brand} ${item.category}`)
      return haystack.includes(query)
    })
  }, [availableToAdd, pickerQuery])

  const lowestPrice = useMemo(() => {
    if (products.length < 2) return null
    return Math.min(...products.map((product) => product.min_price))
  }, [products])

  const priceGap = useMemo(() => {
    if (products.length < 2) return null
    const prices = products.map((product) => product.min_price)
    return Math.max(...prices) - Math.min(...prices)
  }, [products])

  const comparisonRows = useMemo<ComparisonRow[]>(() => {
    if (products.length === 0) return []

    const baseRows: { key: string; label: string; values: string[] }[] = [
      {
        key: '__brand',
        label: messages.compareBrandRow,
        values: products.map((p) => p.brand || messages.compareMissingValue),
      },
      {
        key: '__category',
        label: messages.compareCategoryRow,
        values: products.map((p) => p.category || messages.compareMissingValue),
      },
      {
        key: '__stock',
        label: messages.compareStockRow,
        values: products.map((p) =>
          p.in_stock ? messages.compareInStock : messages.compareOutOfStock,
        ),
      },
      {
        key: '__sizes',
        label: messages.compareFrameSizesRow,
        values: products.map((p) => formatFrameSizes(p)),
      },
    ]

    const specKeys: string[] = []
    const seen = new Set<string>()
    for (const product of products) {
      for (const key of Object.keys(product.specs ?? {})) {
        if (!seen.has(key)) {
          seen.add(key)
          specKeys.push(key)
        }
      }
    }

    const specRows = specKeys.map((key) => ({
      key: `spec:${key}`,
      label: getSpecLabel(key),
      values: products.map((p) => formatSpecValue(p.specs?.[key])),
    }))

    return [...baseRows, ...specRows].map((row) => ({
      ...row,
      differs: products.length >= 2 && new Set(row.values).size > 1,
    }))
  }, [products])

  const diffCount = useMemo(
    () => comparisonRows.filter((row) => row.differs).length,
    [comparisonRows],
  )

  const visibleRows = onlyDifferences
    ? comparisonRows.filter((row) => row.differs)
    : comparisonRows

  function updateSlugs(nextSlugs: string[]) {
    const next = new URLSearchParams(searchParams)
    if (nextSlugs.length === 0) {
      next.delete('slugs')
    } else {
      next.set('slugs', nextSlugs.slice(0, MAX_COMPARE_ITEMS).join(','))
    }
    setSearchParams(next)
  }

  function handleAddSlug(slug: string) {
    if (!slug || selectedSlugs.includes(slug) || selectedSlugs.length >= MAX_COMPARE_ITEMS) return
    setPickerOpen(false)
    setPickerQuery('')
    setHighlightedIndex(0)
    updateSlugs([...selectedSlugs, slug])
  }

  const pickerDisabled =
    catalogLoading || selectedSlugs.length >= MAX_COMPARE_ITEMS || availableToAdd.length === 0
  const safeHighlightIndex =
    filteredToAdd.length > 0 ? Math.min(highlightedIndex, filteredToAdd.length - 1) : 0

  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 767px)')
    const onChange = (event: MediaQueryListEvent) => setIsMobileViewport(event.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  function handleRemoveSlug(slug: string) {
    updateSlugs(selectedSlugs.filter((item) => item !== slug))
  }

  return (
    <div className="space-y-8">
      {/* Full-bleed dark editorial compare header */}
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
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
                {messages.compareTitle}
              </h1>
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold tabular-nums text-orange-400">
                {selectedSlugs.length} / {MAX_COMPARE_ITEMS} {messages.compareSelectedCountSuffix}
              </span>
            </div>
            <p className="mt-2 max-w-2xl text-sm text-neutral-300">{messages.compareSubtitle}</p>
          </div>

          <Link
            to="/products"
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-lg border border-white/20 bg-white/5 px-4 py-2.5 text-xs font-bold tracking-wider text-white uppercase transition-colors hover:border-orange-500 hover:bg-orange-500 sm:self-end"
          >
            {messages.compareBackToCatalog}
          </Link>
        </div>
      </section>

      {catalogError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
        >
          <p className="text-sm font-medium">{messages.compareLoadError}</p>
          <button
            type="button"
            onClick={retryCatalog}
            className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
          >
            {messages.retry}
          </button>
        </div>
      ) : (
        <>
          {/* Picker & Difference Filter Toolbar */}
          <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-neutral-200/90 bg-white p-5 shadow-xs">
            <div ref={pickerRef} className="relative w-full max-w-md">
              <label
                htmlFor="compare-bike-picker"
                className="block text-xs font-semibold text-neutral-700"
              >
                {messages.compareAddLabel}
              </label>

              {/* Native select kept visually hidden for standard form/test compatibility */}
              <select
                id="compare-bike-picker"
                value=""
                tabIndex={-1}
                disabled={
                  catalogLoading ||
                  selectedSlugs.length >= MAX_COMPARE_ITEMS ||
                  availableToAdd.length === 0
                }
                onChange={(event) => handleAddSlug(event.target.value)}
                className="sr-only"
              >
                <option value="">
                  {selectedSlugs.length >= MAX_COMPARE_ITEMS
                    ? messages.compareLimitReached
                    : messages.compareAddPlaceholder}
                </option>
                {availableToAdd.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name} — {formatVnd(item.min_price)}
                  </option>
                ))}
              </select>

              {/* Searchable combobox input + dropdown toggle */}
              <div
                className={`mt-1.5 flex w-full items-center gap-2 rounded-xl border px-3.5 py-2 transition-all ${
                  pickerDisabled
                    ? 'cursor-not-allowed border-neutral-200 bg-neutral-100 opacity-60'
                    : pickerOpen
                      ? 'border-orange-500 bg-white ring-2 ring-orange-500/20'
                      : 'border-neutral-300 bg-neutral-50 hover:border-neutral-400 hover:bg-white'
                }`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-4 w-4 shrink-0 text-neutral-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  type="text"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={pickerOpen}
                  aria-controls="compare-bike-listbox"
                  aria-label={messages.compareAddPlaceholder}
                  disabled={pickerDisabled}
                  value={pickerQuery}
                  placeholder={
                    selectedSlugs.length >= MAX_COMPARE_ITEMS
                      ? messages.compareLimitReached
                      : messages.compareAddPlaceholder
                  }
                  onFocus={() => setPickerOpen(true)}
                  onChange={(event) => {
                    setPickerQuery(event.target.value)
                    setHighlightedIndex(0)
                    setPickerOpen(true)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowDown') {
                      event.preventDefault()
                      setPickerOpen(true)
                      if (filteredToAdd.length > 0) {
                        setHighlightedIndex((prev) => (prev + 1) % filteredToAdd.length)
                      }
                    } else if (event.key === 'ArrowUp') {
                      event.preventDefault()
                      if (filteredToAdd.length > 0) {
                        setHighlightedIndex(
                          (prev) => (prev - 1 + filteredToAdd.length) % filteredToAdd.length,
                        )
                      }
                    } else if (event.key === 'Enter') {
                      if (pickerOpen && filteredToAdd[safeHighlightIndex]) {
                        event.preventDefault()
                        handleAddSlug(filteredToAdd[safeHighlightIndex].slug)
                      }
                    } else if (event.key === 'Escape') {
                      setPickerOpen(false)
                    }
                  }}
                  className="w-full bg-transparent py-0.5 text-sm font-medium text-neutral-900 placeholder:text-neutral-500 focus:outline-none disabled:cursor-not-allowed"
                />

                {pickerQuery && !pickerDisabled && (
                  <button
                    type="button"
                    aria-label={messages.compareClearQuery}
                    onClick={() => {
                      setPickerQuery('')
                      setHighlightedIndex(0)
                      setPickerOpen(true)
                    }}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-200 hover:text-neutral-700"
                  >
                    ×
                  </button>
                )}

                <button
                  type="button"
                  tabIndex={-1}
                  disabled={pickerDisabled}
                  aria-label={messages.compareAddPlaceholder}
                  onClick={() => setPickerOpen((prev) => !prev)}
                  className="flex h-6 w-6 shrink-0 items-center justify-center text-neutral-500 transition-colors hover:text-orange-500 disabled:cursor-not-allowed"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    className={`h-4 w-4 transition-transform duration-200 ${
                      pickerOpen ? 'rotate-180 text-orange-500' : ''
                    }`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              </div>

              {/* Animated custom dropdown panel with bike thumbnails */}
              <div
                id="compare-bike-listbox"
                role="listbox"
                aria-label={messages.compareAddPlaceholder}
                aria-hidden={!pickerOpen}
                className={`absolute right-0 left-0 z-30 mt-2 origin-top overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl shadow-neutral-950/10 transition-all duration-150 ease-out motion-reduce:transition-none ${
                  pickerOpen && !pickerDisabled
                    ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
                    : 'pointer-events-none -translate-y-1.5 scale-[0.98] opacity-0'
                }`}
              >
                {filteredToAdd.length === 0 ? (
                  <p className="px-4 py-5 text-center text-sm text-neutral-500">
                    {messages.compareNoPickerMatch}
                  </p>
                ) : (
                  <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto p-1.5">
                    {filteredToAdd.map((item, idx) => (
                      <li key={item.slug}>
                        <button
                          type="button"
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => handleAddSlug(item.slug)}
                          className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none ${
                            idx === safeHighlightIndex
                              ? 'bg-orange-50/90'
                              : 'hover:bg-orange-50/70'
                          }`}
                        >
                          <div className="h-11 w-16 shrink-0 overflow-hidden rounded-lg border border-neutral-100 bg-white">
                            {item.image_url ? (
                              <img
                                src={formatProductImageUrl(item.image_url, {
                                  aspectRatio: '4:3',
                                  width: 200,
                                })}
                                alt=""
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <span className="text-[10px] font-bold text-neutral-400">BIKE</span>
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate text-sm font-bold ${
                                idx === safeHighlightIndex
                                  ? 'text-orange-600'
                                  : 'text-neutral-950 group-hover:text-orange-600'
                              }`}
                            >
                              {item.name}
                            </p>
                            <p className="text-xs text-neutral-500">
                              {item.brand} · {item.category}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs font-black tabular-nums text-orange-600">
                            {formatVnd(item.min_price)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {products.length >= 2 && (
                <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2 text-sm font-semibold text-neutral-800 transition-colors hover:border-orange-500">
                  <input
                    type="checkbox"
                    checked={onlyDifferences}
                    onChange={(event) => setOnlyDifferences(event.target.checked)}
                    className="h-4 w-4 rounded border-neutral-300 accent-orange-500"
                  />
                  <span>{messages.compareOnlyDifferences}</span>
                </label>
              )}

              {selectedSlugs.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateSlugs([])}
                  className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-bold tracking-wide text-neutral-700 uppercase transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                >
                  {messages.compareClearAll}
                </button>
              )}
            </div>
          </div>

          {detailsError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800"
            >
              <p className="text-sm font-medium">{messages.compareDetailLoadError}</p>
              <button
                type="button"
                onClick={retryDetails}
                className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
              >
                {messages.retry}
              </button>
            </div>
          )}

          {detailsLoading && products.length === 0 ? (
            <div
              role="status"
              className="rounded-2xl border border-neutral-200 bg-white p-10 text-center"
            >
              <p className="text-sm font-medium text-neutral-600">{messages.compareLoading}</p>
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-14 text-center">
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
                  <path d="M16 3h5v5M8 21H3v-5M21 3l-7 7M3 21l7-7" />
                </svg>
              </div>
              <p className="mt-4 text-lg font-black text-neutral-950">{messages.compareEmptyTitle}</p>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-neutral-600">
                {messages.compareEmptyHint}
              </p>

              {catalog.length >= 2 && (
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => updateSlugs(catalog.slice(0, 2).map((item) => item.slug))}
                    className="rounded-lg bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
                  >
                    {messages.compareQuickPairCta}
                  </button>
                  {catalog.length >= 3 && (
                    <button
                      type="button"
                      onClick={() => updateSlugs(catalog.slice(0, 3).map((item) => item.slug))}
                      className="rounded-lg border border-neutral-300 bg-white px-5 py-2.5 text-xs font-bold tracking-wide text-neutral-800 uppercase transition-colors hover:border-neutral-950"
                    >
                      {messages.compareQuickTrioCta}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : isMobileViewport ? (
            <div className="space-y-4">
              {/* Compact summary bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-neutral-200/90 bg-white px-4 py-3 text-xs shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 rounded-full bg-orange-500" />
                  <span className="text-neutral-600">{messages.compareSummaryDiffCount}:</span>
                  <strong className="font-black tabular-nums text-neutral-950">
                    {diffCount} / {comparisonRows.length}
                  </strong>
                </div>
                {priceGap !== null && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-neutral-500">{messages.compareSummaryPriceGap}:</span>
                    <strong className="font-black tabular-nums text-orange-600">
                      {formatVnd(priceGap)}
                    </strong>
                  </div>
                )}
              </div>

              {/* Full-width side-by-side product cards (all bikes fit cleanly on phone screen) */}
              <div
                className={`grid gap-2.5 ${
                  products.length === 1
                    ? 'grid-cols-1'
                    : products.length === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-3'
                }`}
              >
                {products.map((product) => {
                  const isBestPrice = lowestPrice !== null && product.min_price === lowestPrice
                  const thumbUrl = product.images?.[0]?.url ?? product.image_url
                  return (
                    <div
                      key={product.slug}
                      className="flex flex-col justify-between overflow-hidden rounded-xl border border-neutral-200/90 bg-white p-2.5 shadow-xs"
                    >
                      <div>
                        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-neutral-100 bg-white">
                          {thumbUrl ? (
                            <img
                              src={formatProductImageUrl(thumbUrl, {
                                aspectRatio: '4:3',
                                width: 480,
                              })}
                              alt={product.name}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center p-2">
                              <BikeThumbPlaceholder />
                            </div>
                          )}
                          <button
                            type="button"
                            aria-label={`${messages.compareRemovePrefix} ${product.name} ${messages.compareRemoveSuffix}`}
                            onClick={() => handleRemoveSlug(product.slug)}
                            className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-neutral-950/80 text-xs font-bold text-white backdrop-blur-xs transition-colors hover:bg-red-600"
                          >
                            ×
                          </button>
                          {isBestPrice && (
                            <span className="absolute bottom-1.5 left-1.5 rounded bg-orange-500 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                              {messages.compareBestPriceBadge}
                            </span>
                          )}
                        </div>
                        <p className="mt-2 truncate text-[10px] font-semibold text-neutral-500">
                          {product.brand}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-snug font-black text-neutral-950">
                          {product.name}
                        </p>
                        <p className="mt-1.5 text-xs font-black tabular-nums text-orange-600">
                          {formatVnd(product.min_price)}
                        </p>
                      </div>

                      <Link
                        to={`/products/${product.slug}`}
                        className="mt-2.5 inline-flex min-h-8 w-full items-center justify-center rounded-lg bg-neutral-950 px-2 py-1.5 text-[10px] font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-500"
                      >
                        {messages.compareViewDetail}
                      </Link>
                    </div>
                  )
                })}
              </div>

              {/* Stacked spec blocks: label on top, values aligned side-by-side underneath */}
              <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200/90 bg-white shadow-xs">
                {visibleRows.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-neutral-500">
                    {messages.compareNoDifferences}
                  </p>
                ) : (
                  visibleRows.map((row) => (
                    <div
                      key={row.key}
                      className={`px-3.5 py-3 ${row.differs ? 'bg-neutral-50/80' : 'bg-white'}`}
                    >
                      <div className="flex items-center gap-1.5">
                        {row.differs && (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500"
                          />
                        )}
                        <p className="text-[11px] font-bold tracking-wider text-neutral-500 uppercase">
                          {row.label}
                        </p>
                      </div>
                      <div
                        className={`mt-2 grid gap-2.5 ${
                          products.length === 1
                            ? 'grid-cols-1'
                            : products.length === 2
                              ? 'grid-cols-2'
                              : 'grid-cols-3'
                        }`}
                      >
                        {row.values.map((value, idx) => (
                          <div
                            key={`${row.key}-${products[idx]?.slug ?? idx}`}
                            className="min-w-0 text-xs leading-relaxed font-semibold text-neutral-900"
                          >
                            {row.key === '__stock' ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-800">
                                <span
                                  aria-hidden="true"
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    value === messages.compareInStock
                                      ? 'bg-emerald-500'
                                      : 'bg-neutral-400'
                                  }`}
                                />
                                {value}
                              </span>
                            ) : (
                              value
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-neutral-200/90 bg-white shadow-xs">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <caption className="sr-only">{messages.compareTableCaption}</caption>
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50/80 align-top">
                    <th
                      scope="col"
                      className="sticky left-0 z-10 w-56 border-r border-neutral-200/80 bg-neutral-50 px-5 py-5 align-top font-normal"
                    >
                      <div className="flex h-full flex-col justify-between gap-5">
                        <div>
                          <span className="inline-block h-1 w-8 rounded-full bg-orange-500" />
                          <p className="mt-2.5 text-xs font-black tracking-wider text-neutral-950 uppercase">
                            {messages.compareSpecColumn}
                          </p>
                          <p className="mt-1 text-xs text-neutral-500">
                            {messages.compareSummaryHeading}
                          </p>
                        </div>

                        <dl className="space-y-2.5 rounded-xl border border-neutral-200/80 bg-white p-3.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <dt className="text-neutral-500">{messages.compareSummaryDiffCount}</dt>
                            <dd className="whitespace-nowrap font-black tabular-nums text-neutral-950">
                              {diffCount} / {comparisonRows.length}
                            </dd>
                          </div>
                          {priceGap !== null && (
                            <div className="space-y-0.5 border-t border-neutral-100 pt-2">
                              <dt className="text-neutral-500">{messages.compareSummaryPriceGap}</dt>
                              <dd className="whitespace-nowrap text-sm font-black tabular-nums text-orange-600">
                                {formatVnd(priceGap)}
                              </dd>
                            </div>
                          )}
                        </dl>

                        <p className="border-l-2 border-orange-500 pl-2.5 text-[11px] leading-relaxed text-neutral-500">
                          {messages.compareSummaryLegend}
                        </p>
                      </div>
                    </th>
                    {products.map((product) => {
                      const isBestPrice = lowestPrice !== null && product.min_price === lowestPrice
                      const thumbUrl = product.images?.[0]?.url ?? product.image_url
                      return (
                        <th
                          key={product.slug}
                          scope="col"
                          className="min-w-[240px] border-r border-neutral-100 px-5 py-5 font-normal last:border-r-0"
                        >
                          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-neutral-100 bg-white">
                            {thumbUrl ? (
                              <img
                                src={formatProductImageUrl(thumbUrl, {
                                  aspectRatio: '16:10',
                                  width: 640,
                                })}
                                alt={product.name}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center p-3">
                                <BikeThumbPlaceholder />
                              </div>
                            )}

                            <button
                              type="button"
                              aria-label={`${messages.compareRemovePrefix} ${product.name} ${messages.compareRemoveSuffix}`}
                              onClick={() => handleRemoveSlug(product.slug)}
                              className="absolute top-2.5 right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-neutral-950/75 text-sm font-bold text-white backdrop-blur-xs transition-colors hover:bg-red-600"
                            >
                              ×
                            </button>

                            {isBestPrice && (
                              <span className="absolute bottom-2.5 left-2.5 rounded-md bg-orange-500 px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow-xs">
                                {messages.compareBestPriceBadge}
                              </span>
                            )}
                          </div>

                          <div className="mt-3.5">
                            <p className="text-xs font-semibold text-neutral-500">
                              {product.brand}
                            </p>
                            <p className="mt-0.5 text-base font-black tracking-tight text-neutral-950">
                              {product.name}
                            </p>
                            <p className="mt-2 text-lg font-black tabular-nums text-orange-600">
                              {formatVnd(product.min_price)}
                            </p>
                          </div>

                          <div className="mt-4">
                            <Link
                              to={`/products/${product.slug}`}
                              className="inline-flex w-full items-center justify-center rounded-lg bg-neutral-950 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-500"
                            >
                              {messages.compareViewDetail}
                            </Link>
                          </div>
                        </th>
                      )
                    })}
                  </tr>
                </thead>

                <tbody className="divide-y divide-neutral-100">
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={products.length + 1}
                        className="px-5 py-10 text-center text-sm text-neutral-500"
                      >
                        {messages.compareNoDifferences}
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row) => (
                      <tr
                        key={row.key}
                        className={row.differs ? 'bg-neutral-50/70' : 'bg-white'}
                      >
                        <th
                          scope="row"
                          className={`sticky left-0 z-10 border-r border-neutral-200/80 px-5 py-4 text-xs font-bold text-neutral-700 ${
                            row.differs
                              ? 'border-l-2 border-l-orange-500 bg-neutral-50'
                              : 'bg-white'
                          }`}
                        >
                          <span>{row.label}</span>
                        </th>
                        {row.values.map((value, idx) => (
                          <td
                            key={`${row.key}-${products[idx]?.slug ?? idx}`}
                            className="border-r border-neutral-100 px-5 py-4 text-sm font-medium text-neutral-900 last:border-r-0"
                          >
                            {row.key === '__stock' ? (
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-800">
                                <span
                                  aria-hidden="true"
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    value === messages.compareInStock
                                      ? 'bg-emerald-500'
                                      : 'bg-neutral-400'
                                  }`}
                                />
                                {value}
                              </span>
                            ) : (
                              value
                            )}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
