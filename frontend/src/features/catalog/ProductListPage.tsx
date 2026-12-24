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

function BikeCardPlaceholder() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 220 130"
      className="h-28 w-44 text-neutral-400 transition-colors group-hover:text-orange-500"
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

  if (prevSearchKey !== searchKey) {
    setPrevSearchKey(searchKey)
    setSearchDraft(filters.q)
    setMinPriceDraft(filters.min_price !== null ? String(filters.min_price) : '')
    setMaxPriceDraft(filters.max_price !== null ? String(filters.max_price) : '')
  }

  const hasActiveFilters = Boolean(
    filters.q ||
      filters.category ||
      filters.brand ||
      filters.min_price !== null ||
      filters.max_price !== null ||
      filters.frame_size ||
      filters.sort !== 'newest',
  )

  const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize))
  const isPageOutOfRange =
    state.status === 'success' && state.items.length === 0 && state.total > 0 && state.page > 1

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

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-neutral-950 px-6 py-8 text-white sm:px-10 sm:py-10">
        <p className="text-xs font-bold tracking-widest text-orange-400 uppercase">
          {messages.catalogEyebrow}
        </p>
        <h1 className="mt-2 text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
          {messages.productList}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-300">{messages.catalogSubtitle}</p>
      </section>

      <div className="flex flex-col gap-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 sm:flex-row sm:items-end sm:justify-between">
        <form onSubmit={handleSearchSubmit} className="flex flex-1 flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <label
              htmlFor="catalog-search"
              className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
            >
              {messages.searchProductsLabel}
            </label>
            <input
              id="catalog-search"
              type="search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder={messages.searchProductsPlaceholder}
              className="mt-1 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-md bg-orange-500 px-4 py-2 text-sm font-bold text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
          >
            {messages.searchSubmit}
          </button>
        </form>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="catalog-sort"
              className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
            >
              {messages.sortLabel}
            </label>
            <select
              id="catalog-sort"
              value={filters.sort}
              onChange={(event) => updateFilters({ sort: event.target.value as ProductSort })}
              className="mt-1 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
            >
              <option value="newest">{messages.sortNewest}</option>
              <option value="price_asc">{messages.sortPriceAsc}</option>
              <option value="price_desc">{messages.sortPriceDesc}</option>
            </select>
          </div>

          <button
            type="button"
            disabled={!hasActiveFilters}
            onClick={handleClearFilters}
            className="rounded-md border border-neutral-300 bg-white px-3.5 py-2 text-sm font-semibold text-neutral-700 transition-colors hover:border-orange-500 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-neutral-300 disabled:hover:text-neutral-700"
          >
            {messages.clearFilters}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside className="space-y-5 rounded-xl border border-neutral-200 bg-white p-5 lg:col-span-3 lg:self-start">
          <div>
            <label
              htmlFor="filter-category"
              className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
            >
              {messages.filterCategory}
            </label>
            <select
              id="filter-category"
              value={filters.category}
              onChange={(event) => updateFilters({ category: event.target.value })}
              className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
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
              className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
            >
              {messages.filterBrand}
            </label>
            <select
              id="filter-brand"
              value={filters.brand}
              onChange={(event) => updateFilters({ brand: event.target.value })}
              className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
            >
              <option value="">{messages.filterAllBrands}</option>
              {state.brands.map((brand) => (
                <option key={brand.slug} value={brand.slug}>
                  {brand.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-frame-size"
              className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
            >
              {messages.filterFrameSize}
            </label>
            <select
              id="filter-frame-size"
              value={filters.frame_size}
              onChange={(event) => updateFilters({ frame_size: event.target.value })}
              className="mt-1.5 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
            >
              <option value="">{messages.filterAllSizes}</option>
              {FRAME_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handlePriceSubmit} className="space-y-3 border-t border-neutral-100 pt-4">
            <div>
              <label
                htmlFor="filter-min-price"
                className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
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
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="filter-max-price"
                className="block text-xs font-bold tracking-wide text-neutral-700 uppercase"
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
                className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-orange-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-md bg-neutral-950 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600"
            >
              {messages.applyPriceFilter}
            </button>
          </form>
        </aside>

        <section className="space-y-6 lg:col-span-9">
          {state.status === 'loading' && (
            <div className="space-y-4">
              <p role="status" className="text-sm font-medium text-neutral-600">
                {messages.catalogLoading}
              </p>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-72 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100"
                  />
                ))}
              </div>
            </div>
          )}

          {state.status === 'invalid_range' && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm font-medium text-red-800"
            >
              {state.errorMessage ?? messages.invalidPriceRange}
            </div>
          )}

          {state.status === 'error' && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 p-6 text-red-800"
            >
              <p className="text-sm font-medium">{state.errorMessage ?? messages.catalogLoadError}</p>
              <button
                type="button"
                onClick={state.retry}
                className="rounded-md bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
              >
                {messages.retry}
              </button>
            </div>
          )}

          {isPageOutOfRange && (
            <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
              <p className="text-sm font-medium text-neutral-700">
                {messages.catalogPageOutOfRange}
              </p>
              <button
                type="button"
                onClick={() => updateFilters({ page: 1 }, false)}
                className="mt-4 rounded-md bg-orange-500 px-5 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
              >
                {messages.backToFirstPage}
              </button>
            </div>
          )}

          {state.status === 'success' && state.items.length === 0 && !isPageOutOfRange && (
            <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-10 text-center">
              <p className="text-sm font-medium text-neutral-700">{messages.catalogEmpty}</p>
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-4 rounded-md bg-orange-500 px-5 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
              >
                {messages.clearFilters}
              </button>
            </div>
          )}

          {state.status === 'success' && state.items.length > 0 && (
            <>
              <p className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">
                {messages.catalogShowingPrefix} {state.items.length} / {state.total}{' '}
                {messages.catalogProductsUnit}
              </p>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {state.items.map((product) => (
                  <Link
                    key={product.id}
                    to={`/products/${product.slug}`}
                    className="group flex flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white transition-all hover:-translate-y-0.5 hover:border-orange-500 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                  >
                    <div className="relative flex h-44 items-center justify-center bg-neutral-100 p-5">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.name}
                          className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <BikeCardPlaceholder />
                      )}
                      <span
                        className={`absolute top-3 right-3 rounded px-2 py-0.5 text-xs font-bold uppercase ${
                          product.in_stock
                            ? 'bg-neutral-950 text-white'
                            : 'bg-neutral-300 text-neutral-700'
                        }`}
                      >
                        {product.in_stock ? messages.inStock : messages.outOfStock}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <p className="text-xs font-bold tracking-wider text-neutral-500 uppercase">
                          {product.brand} · {product.category}
                        </p>
                        <h2 className="mt-1 text-base font-extrabold text-neutral-950 group-hover:text-orange-600">
                          {product.name}
                        </h2>
                      </div>
                      <p className="mt-4 text-lg font-black text-orange-600">
                        {formatVnd(product.min_price)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4">
                  <button
                    type="button"
                    disabled={state.page <= 1}
                    onClick={() => updateFilters({ page: state.page - 1 }, false)}
                    className="rounded-md border border-neutral-300 px-4 py-2 text-xs font-bold uppercase transition-colors hover:border-orange-500 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {messages.prevPage}
                  </button>

                  <span className="text-xs font-bold text-neutral-600">
                    {messages.catalogPagePrefix} {state.page} / {totalPages}
                  </span>

                  <button
                    type="button"
                    disabled={state.page >= totalPages}
                    onClick={() => updateFilters({ page: state.page + 1 }, false)}
                    className="rounded-md border border-neutral-300 px-4 py-2 text-xs font-bold uppercase transition-colors hover:border-orange-500 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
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
