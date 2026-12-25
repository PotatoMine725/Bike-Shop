import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { messages } from '@/lib/messages'

import { ProductCreateForm } from '../create/ProductCreateForm'
import { ProductImageManager } from '../images/ProductImageManager'
import { ProductVariantManager } from '../variants/ProductVariantManager'
import { useProductManagement } from './useProductManagement'

const notice =
  'rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-4 py-5 text-sm text-[color:var(--admin-color-muted)]'

export function AdminProductEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const management = useProductManagement(id)
  const [feedback, setFeedback] = useState('')
  const detail = management.product.data
  const isDemo = management.source === 'demo'

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {messages.productManagement.editTitle}
          </h1>
          {detail && (
            <p className="mt-1 text-sm text-[color:var(--admin-color-muted)]">{detail.name}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isDemo && (
            <span className="rounded-sm border border-[color:var(--admin-color-border)] px-2.5 py-1 text-xs font-medium text-[color:var(--admin-color-muted)]">
              {messages.adminProductDemo}
            </span>
          )}
          <Link
            to="/admin/products"
            className="inline-flex min-h-10 items-center rounded-sm border border-[color:var(--admin-color-border)] px-3 text-sm font-semibold text-[color:var(--admin-color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
          >
            {messages.productCreate.backToList}
          </Link>
        </div>
      </div>
      <div className="mt-5 max-w-4xl min-w-0 space-y-4">
        {!isDemo ? (
          <p role="status" className={notice}>
            {messages.productManagement.unavailable}
          </p>
        ) : management.product.isPending || management.isLoadingOptions ? (
          <p role="status" className={notice}>
            {messages.adminProductLoading}
          </p>
        ) : management.product.isError || management.isOptionsError ? (
          <div className={notice}>
            <p role="alert" className="text-red-700">
              {messages.adminProductError}
            </p>
            <button
              type="button"
              disabled={management.product.isFetching || management.isFetchingOptions}
              onClick={() => {
                void management.product.refetch()
                void management.refetchOptions()
              }}
              className="mt-2 font-semibold text-[color:var(--admin-color-accent)] disabled:opacity-50"
            >
              {messages.adminProductRetry}
            </button>
          </div>
        ) : !detail ? (
          <p role="status" className={notice}>
            {messages.productManagement.notFound}
          </p>
        ) : (
          <>
            {feedback && (
              <p
                role="status"
                className="rounded-sm border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
              >
                {feedback}
              </p>
            )}
            <ProductCreateForm
              key={detail.id}
              initialValues={{
                name: detail.name,
                slug: detail.slug,
                type: detail.type,
                category_id: detail.category_id,
                brand_id: detail.brand_id,
                description: detail.description,
                is_active: detail.is_active,
              }}
              categories={management.categories}
              brands={management.brands}
              onCreate={async (data) => {
                await management.mutate({ kind: 'update', productId: detail.id, data })
                setFeedback(messages.productManagement.editSuccess(data.name))
              }}
              onCancel={() => navigate('/admin/products')}
            />
            <ProductVariantManager
              variants={detail.variants}
              onSave={(data, variantId) =>
                management.mutate({ kind: 'saveVariant', productId: detail.id, data, variantId })
              }
              onDelete={(variantId) =>
                management.mutate({ kind: 'deleteVariant', productId: detail.id, variantId })
              }
            />
            <ProductImageManager
              images={detail.images}
              variants={detail.variants}
              onUpload={(file, variantId) =>
                management.mutate({ kind: 'uploadImage', productId: detail.id, file, variantId })
              }
              onMove={(imageId, direction) =>
                management.mutate({ kind: 'moveImage', productId: detail.id, imageId, direction })
              }
              onRemove={(imageId) =>
                management.mutate({ kind: 'deleteImage', productId: detail.id, imageId })
              }
              onAssign={(imageId, variantId) =>
                management.mutate({ kind: 'assignImage', productId: detail.id, imageId, variantId })
              }
            />
          </>
        )}
      </div>
    </>
  )
}

