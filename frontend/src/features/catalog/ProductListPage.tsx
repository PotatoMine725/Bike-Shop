import { useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import {
  FRAME_SIZE_OPTIONS,
  type ProductFilters,
  type ProductSort,
} from '@/features/catalog/catalogData'
import {
  buildFilterSearchParams,
  parseProductFilters,
  useProductList,
} from '@/features/catalog/useProductList'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'

const HERO_BACKDROP_IMAGE =
  'https://images.unsplash.com/photo-1789145349184-bb9032f6caa9?auto=format&fit=crop&w=1600&q=85'

const QUICK_CATEGORIES = [
  { slug: '', label: messages.filterAllCategories },
  { slug: 'road', label: 'Xe đạp Road' },
  { slug: 'mtb', label: 'Xe đạp MTB' },
  { slug: 'touring', label: 'Xe đạp Touring' },
  { slug: 'hybrid', label: 'Xe đạp Hybrid' },
  { slug: 'phu-kien', label: 'Phụ kiện' },
] as const

const PRICE_PRESETS = [
  { label: messages.filterPriceUnder15m, min: null, max: 15_000_000 },
  { label: messages.filterPrice15to30m, min: 15_000_000, max: 30_000_000 },
  { label: messages.filterPriceOver30m, min: 30_000_000, max: null },
] as const

function BikeCardPlaceholder() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 130"
      className="h-28 w-44 text-neutral-300 transition-colors group-hover:text-orange-500"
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

interface ActiveChip {
  key: string
  label: string
  onRemove: () => void
}

export function ProductListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const searchKey = searchParams.toString()
  const filters = useMemo(() => parseProductFilters(new URLSearchParams(searchKey)), [searchKey])
  const state = useProductList(filters, searchKey)

  const [prevSearchKey, setPrevSearchKey] = useState(searchKey)
  const [searchDraft, setSearchDraft] = useState(filters.q)
  const [minPriceDraft, setMinPriceDraft] = useState(
    filters.min_price !== null ? String(filters.min_price) : '',
  )
  const [maxPriceDraft, setMaxPriceDraft] = useState(
    filters.max_price !== null ? String(filters.max_price) : '',
  )
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)

  if (prevSearchKey !== searchKey) {
    setPrevSearchKey(searchKey)
    setSearchDraft(filters.q)
    setMinPriceDraft(filters.min_price !== null ? String(filters.min_price) : '')
    setMaxPriceDraft(filters.max_price !== null ? String(filters.max_price) : '')
  }

  function updateFilters(patch: Partial<ProductFilters>, resetPage = true) {
    const next: ProductFilters = {
      ...filters,
      ...patch,
      page: resetPage ? 1 : (patch.page ?? filters.page),
    }
    setSearchParams(buildFilterSearchParams(next))
  }

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault()
    updateFilters({ q: searchDraft.trim() })
  }

  function handlePriceSubmit(event: FormEvent) {
    event.preventDefault()
    const min = minPriceDraft.trim() === '' ? null : Number(minPriceDraft)
    const max = maxPriceDraft.trim() === '' ? null : Number(maxPriceDraft)
    updateFilters({
      min_price: min !== null && Number.isFinite(min) && min >= 0 ? Math.floor(min) : null,
      max_price: max !== null && Number.isFinite(max) && max >= 0 ? Math.floor(max) : null,
    })
  }

  function handleClearFilters() {
    setSearchDraft('')
    setMinPriceDraft('')
    setMaxPriceDraft('')
    setSearchParams(new URLSearchParams())
  }

  const activeChips: ActiveChip[] = []
  if (filters.q) {
    activeChips.push({
      key: 'q',
      label: `“${filters.q}”`,
      onRemove: () => {
        setSearchDraft('')
        updateFilters({ q: '' })
      },
    })
  }
  if (filters.category) {
    const matched = state.categories.find((c) => c.slug === filters.category)
    activeChips.push({
      key: 'category',
      label: matched ? matched.label.replace(/^—\s*/, '') : filters.category,
      onRemove: () => updateFilters({ category: '' }),
    })
  }
  if (filters.brand) {
    const matched = state.brands.find((b) => b.slug === filters.brand)
    activeChips.push({
      key: 'brand',
      label: matched ? matched.name : filters.brand,
      onRemove: () => updateFilters({ brand: '' }),
    })
  }
  if (filters.frame_size) {
    activeChips.push({
      key: 'frame_size',
      label: `${messages.filterFrameSize}: ${filters.frame_size}`,
      onRemove: () => updateFilters({ frame_size: '' }),
    })
  }
  if (filters.min_price !== null || filters.max_price !== null) {
    const minLabel = filters.min_price !== null ? formatVnd(filters.min_price) : '0 ₫'
    const maxLabel = filters.max_price !== null ? formatVnd(filters.max_price) : '∞'
    activeChips.push({
      key: 'price',
      label: `${minLabel} – ${maxLabel}`,
      onRemove: () => {
        setMinPriceDraft('')
        setMaxPriceDraft('')
        updateFilters({ min_price: null, max_price: null })
      },
    })
  }

  const activeFilterCount = activeChips.length
  const hasActiveFilters = activeFilterCount > 0 || filters.sort !== 'newest'

  const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize))
  const isPageOutOfRange =
    state.status === 'success' && state.items.length === 0 && state.total > 0 && state.page > 1

  return (
    <div className="space-y-8">
      {/* Full-bleed dark editorial catalog banner */}
      <section className="relative right-1/2 left-1/2 -mt-10 -mr-[50vw] -ml-[50vw] w-screen overflow-hidden bg-neutral-950 text-white sm:-mt-16">
        <img
          src={HERO_BACKDROP_IMAGE}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-25"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-950/90 to-neutral-950/45"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 h-1 w-full bg-gradient-to-r from-orange-500 via-orange-500/60 to-transparent"
        />

        <div className="relative mx-auto max-w-6xl px-4 pt-12 pb-8 sm:px-8 sm:pt-16 sm:pb-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-bold tracking-[0.2em] text-orange-400 uppercase">
                {messages.catalogEyebrow}
              </p>
              <h1 className="mt-2 text-3xl font-black tracking-tight uppercase italic sm:text-5xl">
                {messages.productList}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-neutral-300 sm:text-base">
                {messages.catalogSubtitle}
              </p>
            </div>

            <Link
              to="/compare"
              className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-lg border border-white/20 bg-white/5 px-4 py-2.5 text-xs font-bold tracking-wider text-white uppercase backdrop-blur-sm transition-colors hover:border-orange-500 hover:bg-orange-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:self-end"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M16 3h5v5M8 21H3v-5M21 3l-7 7M3 21l7-7" />
              </svg>
              {messages.catalogCompareCta}
            </Link>
          </div>

          {/* Quick category tabs */}
          <div
            role="group"
            aria-label={messages.catalogQuickCategories}
            className="mt-7 flex items-center gap-2 overflow-x-auto pb-1"
          >
            {QUICK_CATEGORIES.map((tab) => {
              const isSelected = filters.category === tab.slug
              return (
                <button
                  key={tab.slug || 'all'}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => updateFilters({ category: tab.slug })}
                  className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                    isSelected
                      ? 'bg-orange-500 text-white'
                      : 'border border-white/15 bg-white/5 text-neutral-300 hover:border-white/40 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* Fixed-width Search & Sort Command Bar */}
      <div className="w-full rounded-2xl border border-neutral-200/90 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <form onSubmit={handleSearchSubmit} className="flex w-full flex-1 flex-wrap items-end gap-2.5">
            <div className="min-w-56 flex-1">
              <label
                htmlFor="catalog-search"
                className="block text-xs font-semibold text-neutral-700"
              >
                {messages.searchProductsLabel}
              </label>
              <div className="relative mt-1.5">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-400"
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
                  id="catalog-search"
                  type="search"
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.target.value)}
                  placeholder={messages.searchProductsPlaceholder}
                  className="w-full rounded-lg border border-neutral-300 bg-neutral-50 py-2.5 pr-9 pl-10 text-sm text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
                />
                {searchDraft && (
                  <button
                    type="button"
                    aria-label={messages.clearSearch}
                    onClick={() => {
                      setSearchDraft('')
                      if (filters.q) updateFilters({ q: '' })
                    }}
                    className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-neutral-200 hover:text-neutral-700"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 24 24"
                      className="h-3.5 w-3.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    >
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            </div>

            <button
              type="submit"
              className="rounded-lg bg-orange-500 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
            >
              {messages.searchSubmit}
            </button>
          </form>

          <div className="flex flex-wrap items-end gap-2.5">
            <div>
              <label
                htmlFor="catalog-sort"
                className="block text-xs font-semibold text-neutral-700"
              >
                {messages.sortLabel}
              </label>
              <select
                id="catalog-sort"
                value={filters.sort}
                onChange={(event) => updateFilters({ sort: event.target.value as ProductSort })}
                className="mt-1.5 rounded-lg border border-neutral-300 bg-neutral-50 px-3.5 py-2.5 text-sm font-medium text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
              >
                <option value="newest">{messages.sortNewest}</option>
                <option value="price_asc">{messages.sortPriceAsc}</option>
                <option value="price_desc">{messages.sortPriceDesc}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              aria-controls="catalog-filter-sidebar"
              className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-950 lg:hidden"
            >
              <span>{mobileFiltersOpen ? messages.filterToggleHide : messages.filterToggleShow}</span>
              {activeFilterCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-500 px-1.5 text-xs font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={!hasActiveFilters}
              onClick={handleClearFilters}
              className="rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-neutral-700 transition-colors hover:border-orange-500 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-neutral-300 disabled:hover:text-neutral-700"
            >
              {messages.clearFilters}
            </button>
          </div>
        </div>
      </div>

      {/* Main Catalog Grid: Sidebar + Results */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside
          id="catalog-filter-sidebar"
          className={`${
            mobileFiltersOpen ? 'block' : 'hidden'
          } space-y-6 rounded-2xl border border-neutral-200/90 bg-white p-5 lg:sticky lg:top-24 lg:col-span-3 lg:block lg:self-start`}
        >
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
            <h2 className="text-sm font-extrabold tracking-tight text-neutral-950">
              {messages.filterPanelTitle}
            </h2>
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-orange-50 px-2 py-0.5 text-xs font-bold text-orange-600">
                {activeFilterCount}
              </span>
            )}
          </div>

          <div>
            <label
              htmlFor="filter-category"
              className="block text-xs font-semibold text-neutral-700"
            >
              {messages.filterCategory}
            </label>
            <select
              id="filter-category"
              value={filters.category}
              onChange={(event) => updateFilters({ category: event.target.value })}
              className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
            >
              <option value="">{messages.filterAllCategories}</option>
              {state.categories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-brand"
              className="block text-xs font-semibold text-neutral-700"
            >
              {messages.filterBrand}
            </label>
            <select
              id="filter-brand"
              value={filters.brand}
              onChange={(event) => updateFilters({ brand: event.target.value })}
              className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
            >
              <option value="">{messages.filterAllBrands}</option>
              {state.brands.map((brand) => (
                <option key={brand.slug} value={brand.slug}>
                  {brand.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5">
            <label
              htmlFor="filter-frame-size"
              className="block text-xs font-semibold text-neutral-700"
            >
              {messages.filterFrameSize}
            </label>
            <select
              id="filter-frame-size"
              value={filters.frame_size}
              onChange={(event) => updateFilters({ frame_size: event.target.value })}
              className="w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
            >
              <option value="">{messages.filterAllSizes}</option>
              {FRAME_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>

            <div
              className="grid grid-cols-5 gap-1.5"
              role="group"
              aria-label={messages.filterQuickSizes}
            >
              {FRAME_SIZE_OPTIONS.map((size) => {
                const active = filters.frame_size === size
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateFilters({ frame_size: active ? '' : size })}
                    className={`rounded-md py-1.5 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                      active
                        ? 'bg-neutral-950 text-white'
                        : 'border border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-orange-500 hover:text-orange-600'
                    }`}
                  >
                    {size}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-3 border-t border-neutral-100 pt-4">
            <p className="text-xs font-semibold text-neutral-700">{messages.filterPricePresets}</p>
            <div className="flex flex-wrap gap-1.5">
              {PRICE_PRESETS.map((preset) => {
                const isSelected =
                  filters.min_price === preset.min && filters.max_price === preset.max
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (isSelected) {
                        setMinPriceDraft('')
                        setMaxPriceDraft('')
                        updateFilters({ min_price: null, max_price: null })
                      } else {
                        setMinPriceDraft(preset.min !== null ? String(preset.min) : '')
                        setMaxPriceDraft(preset.max !== null ? String(preset.max) : '')
                        updateFilters({ min_price: preset.min, max_price: preset.max })
                      }
                    }}
                    className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'bg-orange-500 text-white'
                        : 'border border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-orange-500 hover:text-orange-600'
                    }`}
                  >
                    {preset.label}
                  </button>
                )
              })}
            </div>

            <form onSubmit={handlePriceSubmit} className="space-y-3 pt-1">
              <div>
                <label
                  htmlFor="filter-min-price"
                  className="block text-xs font-semibold text-neutral-700"
                >
                  {messages.filterMinPrice}
                </label>
                <input
                  id="filter-min-price"
                  type="number"
                  min={0}
                  step={1}
                  value={minPriceDraft}
                  onChange={(event) => setMinPriceDraft(event.target.value)}
                  placeholder="0"
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm tabular-nums text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="filter-max-price"
                  className="block text-xs font-semibold text-neutral-700"
                >
                  {messages.filterMaxPrice}
                </label>
                <input
                  id="filter-max-price"
                  type="number"
                  min={0}
                  step={1}
                  value={maxPriceDraft}
                  onChange={(event) => setMaxPriceDraft(event.target.value)}
                  placeholder="60000000"
                  className="mt-1 w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 text-sm tabular-nums text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-lg bg-neutral-950 px-4 py-2.5 text-xs font-bold tracking-wider text-white uppercase transition-colors hover:bg-orange-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
              >
                {messages.applyPriceFilter}
              </button>
            </form>
          </div>
        </aside>

        <section className="min-w-0 space-y-5 lg:col-span-9" aria-live="polite">
          {/* Stable results header row: count on left, removable filter chips on right (zero sidebar shift) */}
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
            {state.status === 'success' && state.items.length > 0 ? (
              <p className="text-sm font-semibold text-neutral-600">
                {messages.catalogShowingPrefix} {state.items.length} / {state.total}{' '}
                {messages.catalogProductsUnit}
              </p>
            ) : (
              <span />
            )}

            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-neutral-500">
                  {messages.activeFiltersLabel}:
                </span>
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onRemove}
                    aria-label={`${messages.removeFilterPrefix} ${chip.label}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-neutral-950 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-orange-600"
                  >
                    <span>{chip.label}</span>
                    <span aria-hidden="true" className="text-neutral-400">
                      ×
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {state.status === 'loading' && (
            <div className="space-y-4">
              <p role="status" className="text-sm font-medium text-neutral-600">
                {messages.catalogLoading}
              </p>
              <div
                className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3"
                aria-hidden="true"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className="overflow-hidden rounded-2xl border border-neutral-200 bg-white"
                  >
                    <div className="aspect-[4/3] animate-pulse bg-neutral-100" />
                    <div className="space-y-3 p-5">
                      <div className="h-3 w-24 animate-pulse rounded bg-neutral-100" />
                      <div className="h-5 w-4/5 animate-pulse rounded bg-neutral-200" />
                      <div className="h-6 w-32 animate-pulse rounded bg-neutral-100" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {state.status === 'invalid_range' && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-medium text-red-800"
            >
              {state.errorMessage ?? messages.invalidPriceRange}
            </div>
          )}

          {state.status === 'error' && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
            >
              <p className="text-sm font-medium">{state.errorMessage ?? messages.catalogLoadError}</p>
              <button
                type="button"
                onClick={state.retry}
                className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
              >
                {messages.retry}
              </button>
            </div>
          )}

          {isPageOutOfRange && (
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 p-12 text-center">
              <p className="text-base font-bold text-neutral-900">
                {messages.catalogPageOutOfRange}
              </p>
              <button
                type="button"
                onClick={() => updateFilters({ page: 1 }, false)}
                className="mt-5 rounded-lg bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wider text-white uppercase transition-colors hover:bg-orange-600"
              >
                {messages.backToFirstPage}
              </button>
            </div>
          )}

          {state.status === 'success' && state.items.length === 0 && !isPageOutOfRange && (
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-neutral-200/70 text-neutral-500">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </div>
              <p className="mt-4 text-base font-bold text-neutral-900">{messages.catalogEmpty}</p>
              <p className="mx-auto mt-1.5 max-w-md text-sm text-neutral-600">
                {messages.catalogEmptyHint}
              </p>
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-5 rounded-lg bg-orange-500 px-5 py-2.5 text-xs font-bold tracking-wider text-white uppercase transition-colors hover:bg-orange-600"
              >
                {messages.clearFilters}
              </button>
            </div>
          )}

          {state.status === 'success' && state.items.length > 0 && (
            <>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
                {state.items.map((product, index) => (
                  <Link
                    key={product.id}
                    to={`/products/${product.slug}`}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-neutral-200/90 bg-white transition-all duration-200 hover:-translate-y-1 hover:border-orange-500/80 hover:shadow-xl hover:shadow-neutral-950/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.name}
                          width={640}
                          height={480}
                          loading={index < 2 ? undefined : 'lazy'}
                          {...(index < 2 ? ({ fetchpriority: 'high' } as Record<string, string>) : {})}
                          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center p-5">
                          <BikeCardPlaceholder />
                        </div>
                      )}

                      <span className="absolute top-3 left-3 rounded-md bg-white/90 px-2.5 py-1 text-[11px] font-bold tracking-wide text-neutral-900 backdrop-blur-xs">
                        {product.brand}
                      </span>

                      <span
                        className={`absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-bold ${
                          product.in_stock
                            ? 'bg-neutral-950/85 text-white backdrop-blur-xs'
                            : 'bg-neutral-200/95 text-neutral-600'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            product.in_stock ? 'bg-emerald-400' : 'bg-neutral-400'
                          }`}
                        />
                        {product.in_stock ? messages.inStock : messages.outOfStock}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-5">
                      <div>
                        <p className="text-xs font-medium text-neutral-500">{product.category}</p>
                        <h2 className="mt-1 text-base leading-snug font-extrabold tracking-tight text-neutral-950 transition-colors group-hover:text-orange-600">
                          {product.name}
                        </h2>
                      </div>

                      <div className="mt-5 flex items-baseline justify-between border-t border-neutral-100 pt-3.5">
                        <p className="text-lg font-black tabular-nums text-orange-600">
                          {formatVnd(product.min_price)}
                        </p>
                        <span className="text-xs font-bold text-neutral-400 transition-colors group-hover:text-neutral-950">
                          {messages.catalogViewDetail}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-5">
                  <button
                    type="button"
                    disabled={state.page <= 1}
                    onClick={() => updateFilters({ page: state.page - 1 }, false)}
                    className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-bold uppercase transition-colors hover:border-orange-500 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {messages.prevPage}
                  </button>

                  <span className="text-xs font-bold tabular-nums text-neutral-600">
                    {messages.catalogPagePrefix} {state.page} / {totalPages}
                  </span>

                  <button
                    type="button"
                    disabled={state.page >= totalPages}
                    onClick={() => updateFilters({ page: state.page + 1 }, false)}
                    className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-bold uppercase transition-colors hover:border-orange-500 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {messages.nextPage}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}
