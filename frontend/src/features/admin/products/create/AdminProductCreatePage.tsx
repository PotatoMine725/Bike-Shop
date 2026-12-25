import { Link, useNavigate } from 'react-router-dom'

import { messages } from '@/lib/messages'

import { ProductCreateForm } from './ProductCreateForm'
import type { ProductCreateData } from './productCreate'
import { useCreateAdminProduct } from './useCreateAdminProduct'

export function AdminProductCreatePage() {
  const navigate = useNavigate()
  const mutation = useCreateAdminProduct()
  const isDemo = mutation.source === 'demo'

  async function createProduct(data: ProductCreateData) {
    const created = await mutation.mutateAsync(data)
    navigate('/admin/products', { replace: true, state: { createdProductName: created.name } })
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{messages.productCreate.title}</h1>
        {isDemo && (
          <span className="rounded-sm border border-[color:var(--admin-color-border)] px-2.5 py-1 text-xs font-medium text-[color:var(--admin-color-muted)]">
            {messages.adminProductDemo}
          </span>
        )}
      </div>
      <div className="mt-5">
        {isDemo ? (
          mutation.isLoadingOptions ? (
            <div className="rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-4 py-6">
              <p role="status" className="text-sm text-[color:var(--admin-color-muted)]">
                {messages.productCreate.optionsLoading}
              </p>
            </div>
          ) : mutation.isOptionsError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-4 py-5">
              <p role="alert" className="text-sm text-red-700">
                {messages.productCreate.optionsError}
              </p>
              <button
                type="button"
                onClick={() => void mutation.refetchOptions()}
                disabled={mutation.isFetchingOptions}
                className="min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {messages.productCreate.optionsRetry}
              </button>
            </div>
          ) : (
            <>
              <p className="mb-3 text-sm text-[color:var(--admin-color-muted)]">
                {messages.productCreate.demoSessionNote}
              </p>
              <ProductCreateForm
                categories={mutation.categories}
                brands={mutation.brands}
                onCreate={createProduct}
                onCancel={() => navigate('/admin/products')}
              />
            </>
          )
        ) : (
          <div className="rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-4 py-5">
            <p role="status" className="text-sm text-[color:var(--admin-color-muted)]">
              {messages.productCreate.unavailable}
            </p>
            <Link
              to="/admin/products"
              className="mt-3 inline-flex min-h-10 items-center rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-semibold text-[color:var(--admin-color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
            >
              {messages.productCreate.backToList}
            </Link>
          </div>
        )}
      </div>
    </>
  )
}

