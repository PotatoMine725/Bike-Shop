import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import {
  type ComparableProductDetail,
  MAX_COMPARE_ITEMS,
  parseCompareSlugs,
} from '@/features/compare/compareApi'
import { useComparableCatalog, useComparedProducts } from '@/features/compare/useCompareBikes'
import { formatVnd } from '@/lib/format'
import { messages } from '@/lib/messages'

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

interface ComparisonRow {
  key: string
  label: string
  values: string[]
  differs: boolean
}

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [onlyDifferences, setOnlyDifferences] = useState(false)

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

  const lowestPrice = useMemo(() => {
    if (products.length < 2) return null
    return Math.min(...products.map((product) => product.min_price))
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
        values: products.map((p) => (p.in_stock ? messages.compareInStock : messages.compareOutOfStock)),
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
    updateSlugs([...selectedSlugs, slug])
  }

  function handleRemoveSlug(slug: string) {
    updateSlugs(selectedSlugs.filter((item) => item !== slug))
  }

  return (
    <div className="space-y-8">
      <section className="rounded-3xl bg-neutral-950 px-6 py-8 text-white sm:px-10">
        <h1 className="text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
          {messages.compareTitle}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-300">{messages.compareSubtitle}</p>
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
          <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <div className="w-full max-w-sm">
              <label
                htmlFor="compare-bike-picker"
                className="block text-sm font-semibold text-neutral-800"
              >
                {messages.compareAddLabel}
              </label>
              <select
                id="compare-bike-picker"
                value=""
                disabled={
                  catalogLoading ||
                  selectedSlugs.length >= MAX_COMPARE_ITEMS ||
                  availableToAdd.length === 0
                }
                onChange={(event) => handleAddSlug(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-neutral-50/50 px-3.5 py-2.5 text-sm text-neutral-900 focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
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
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {products.length >= 2 && (
                <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-neutral-800">
                  <input
                    type="checkbox"
                    checked={onlyDifferences}
                    onChange={(event) => setOnlyDifferences(event.target.checked)}
                    className="h-4 w-4 rounded border-neutral-300 text-orange-500 focus:ring-orange-500"
                  />
                  <span>{messages.compareOnlyDifferences}</span>
                </label>
              )}

              {selectedSlugs.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateSlugs([])}
                  className="rounded-lg border border-neutral-300 px-3.5 py-2 text-xs font-bold tracking-wide text-neutral-700 uppercase hover:border-red-300 hover:text-red-700"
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
            <div className="rounded-3xl border border-dashed border-neutral-300 bg-neutral-50 p-12 text-center">
              <p className="text-base font-bold text-neutral-900">{messages.compareEmptyTitle}</p>
              <p className="mt-2 text-sm text-neutral-500">{messages.compareEmptyHint}</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-3xl border border-neutral-200 bg-white shadow-sm">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <caption className="sr-only">{messages.compareTableCaption}</caption>
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50/80 align-top">
                    <th
                      scope="col"
                      className="sticky left-0 z-10 w-48 bg-neutral-50 px-5 py-5 text-xs font-black tracking-wider text-neutral-500 uppercase"
                    >
                      {messages.compareSpecColumn}
                    </th>
                    {products.map((product) => {
                      const isBestPrice = lowestPrice !== null && product.min_price === lowestPrice
                      return (
                        <th key={product.slug} scope="col" className="min-w-[220px] px-5 py-5 font-normal">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-neutral-500">
                                {product.brand}
                              </p>
                              <p className="mt-0.5 text-base font-black text-neutral-950">
                                {product.name}
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label={`${messages.compareRemovePrefix} ${product.name} ${messages.compareRemoveSuffix}`}
                              onClick={() => handleRemoveSlug(product.slug)}
                              className="rounded-lg border border-neutral-200 px-2 py-1 text-xs font-bold text-neutral-500 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                            >
                              ×
                            </button>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span className="text-lg font-black text-orange-600 tabular-nums">
                              {formatVnd(product.min_price)}
                            </span>
                            {isBestPrice && (
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                                {messages.compareBestPriceBadge}
                              </span>
                            )}
                          </div>

                          <div className="mt-4">
                            <Link
                              to={`/products/${product.slug}`}
                              className="inline-flex rounded-lg bg-neutral-950 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-orange-600"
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
                        className="px-5 py-8 text-center text-sm text-neutral-500"
                      >
                        {messages.compareNoDifferences}
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row) => (
                      <tr
                        key={row.key}
                        className={row.differs ? 'bg-orange-50/35' : 'bg-white'}
                      >
                        <th
                          scope="row"
                          className={`sticky left-0 z-10 px-5 py-4 text-xs font-bold text-neutral-700 ${
                            row.differs ? 'bg-orange-50/80' : 'bg-white'
                          }`}
                        >
                          {row.label}
                        </th>
                        {row.values.map((value, idx) => (
                          <td
                            key={`${row.key}-${products[idx]?.slug ?? idx}`}
                            className="px-5 py-4 text-sm text-neutral-900"
                          >
                            {value}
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
