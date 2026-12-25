import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { messages } from '@/lib/messages'

import { ProductRowActions } from './management/ProductRowActions'
import { useProductManagement } from './management/useProductManagement'
import { ProductListFilters } from './ProductListFilters'
import { ProductListTable } from './ProductListTable'
import {
  defaultProductQuery,
  type AdminProductFilters,
  type AdminProductQuery,
  type AdminProductResult,
} from './types'
import { useAdminProducts } from './useAdminProducts'

const pageButtonClass =
  'min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:cursor-not-allowed disabled:opacity-50'
const countFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })

function ProductListPagination({
  result,
  isUpdating,
  onPageChange,
}: {
  result: AdminProductResult
  isUpdating: boolean
  onPageChange: (page: number) => void
}) {
  const start = (result.page - 1) * result.size + 1
  const end = Math.min(result.page * result.size, result.total)

  return (
    <nav
      aria-label={messages.adminProductPagination}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--admin-color-border)] px-4 py-3"
    >
      <p aria-live="polite" className="text-sm text-[color:var(--admin-color-muted)] tabular-nums">
        {result.total === 0
          ? messages.adminProductZeroResults
          : messages.adminProductResultRange(
              countFormat.format(start),
              countFormat.format(end),
              countFormat.format(result.total),
            )}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={isUpdating || result.page <= 1}
          onClick={() => onPageChange(result.page - 1)}
          className={pageButtonClass}
        >
          {messages.adminProductPreviousPage}
        </button>
        <button
          type="button"
          disabled={isUpdating || end >= result.total}
          onClick={() => onPageChange(result.page + 1)}
          className={pageButtonClass}
        >
          {messages.adminProductNextPage}
        </button>
      </div>
    </nav>
  )
}

export function AdminProductList() {
  const location = useLocation()
  const navigate = useNavigate()
  const createdProductName =
    typeof location.state === 'object' &&
    location.state !== null &&
    'createdProductName' in location.state &&
    typeof location.state.createdProductName === 'string'
      ? location.state.createdProductName
      : null
  const [feedback, setFeedback] = useState(() =>
    createdProductName ? messages.productCreate.success(createdProductName) : '',
  )
  const [filters, setFilters] = useState<AdminProductFilters>(defaultProductQuery)
  const [query, setQuery] = useState<AdminProductQuery>(defaultProductQuery)
  const products = useAdminProducts(query)
  const management = useProductManagement()
  const isDemo = products.source === 'demo'

  useEffect(() => {
    if (createdProductName) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
    }
  }, [createdProductName, location.pathname, location.search, navigate])

  if (
    products.data &&
    !products.isPlaceholderData &&
    products.data.items.length === 0 &&
    products.data.total > 0 &&
    query.page > 1
  ) {
    const validPage = Math.max(1, Math.ceil(products.data.total / products.data.size))
    if (query.page !== validPage) {
      setQuery((current) => ({ ...current, page: validPage }))
    }
  }

  function applyFilters() {
    setQuery({ ...filters, q: filters.q.trim(), page: 1, size: defaultProductQuery.size })
  }

  function resetFilters() {
    setFilters(defaultProductQuery)
    setQuery(defaultProductQuery)
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{messages.products}</h1>
        {isDemo && (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-sm border border-[color:var(--admin-color-border)] px-2.5 py-1 text-xs font-medium text-[color:var(--admin-color-muted)]">
              {messages.adminProductDemo}
            </span>
            <Link
              to="/admin/products/new"
              className="inline-flex min-h-10 items-center rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
            >
              {messages.productCreate.title}
            </Link>
          </div>
        )}
      </div>
      {feedback && (
        <p
          role="status"
          className="mt-4 rounded-sm border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          {feedback}
        </p>
      )}
      <div className="mt-5 min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]">
        {!isDemo ? (
          <p role="status" className="px-4 py-5 text-sm text-[color:var(--admin-color-muted)]">
            {messages.adminProductUnavailable}
          </p>
        ) : (
          <>
            <ProductListFilters
              filters={filters}
              categories={products.categories}
              onChange={setFilters}
              onApply={applyFilters}
              onReset={resetFilters}
            />
            {products.isPending && (
              <p role="status" className="px-4 py-8 text-sm text-[color:var(--admin-color-muted)]">
                {messages.adminProductLoading}
              </p>
            )}
            {products.isError && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-5">
                <p role="alert" className="text-sm text-red-700">
                  {messages.adminProductError}
                </p>
                <button
                  type="button"
                  onClick={() => void products.refetch()}
                  disabled={products.isFetching}
                  className={pageButtonClass}
                >
                  {messages.adminProductRetry}
                </button>
              </div>
            )}
            {products.data && (
              <>
                {products.data.items.length > 0 ? (
                  <ProductListTable
                    products={products.data.items}
                    renderActions={(product) => (
                      <ProductRowActions
                        product={product}
                        editHref={`/admin/products/${product.id}/edit`}
                        onToggle={async (id, active) => {
                          await management.mutate({ kind: 'status', productId: id, active })
                        }}
                        onDelete={async (id) => {
                          await management.mutate({ kind: 'delete', productId: id })
                          setFeedback(messages.productManagement.deleteSuccess(product.name))
                        }}
                        onFeedback={setFeedback}
                      />
                    )}
                  />
                ) : (
                  <p
                    role="status"
                    className="px-4 py-10 text-center text-sm text-[color:var(--admin-color-muted)]"
                  >
                    {messages.adminProductEmpty}
                  </p>
                )}
                <ProductListPagination
                  result={products.data}
                  isUpdating={products.isPlaceholderData}
                  onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
                />
              </>
            )}
          </>
        )}
      </div>
    </>
  )
}
