import { useId, useRef, useState, type FormEvent } from 'react'

import { messages } from '@/lib/messages'

import { ConfirmDeleteDialog } from '../management/ConfirmDeleteDialog'
import {
  orderedProductImages,
  validateImageFile,
  type ImageDirection,
  type ProductImage,
} from './productImage'

interface ProductImageManagerProps {
  images: readonly ProductImage[]
  variants: readonly { id: string; sku: string }[]
  onUpload: (file: File, variantId: string | null) => Promise<void>
  onMove: (id: string, direction: ImageDirection) => Promise<void>
  onRemove: (id: string) => Promise<void>
  onAssign: (id: string, variantId: string | null) => Promise<void>
}

const selectClass =
  'w-full min-w-0 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-2 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)]'
const actionClass =
  'min-h-9 rounded-sm border border-[color:var(--admin-color-border)] px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-40'

export function ProductImageManager({
  images,
  variants,
  onUpload,
  onMove,
  onRemove,
  onAssign,
}: ProductImageManagerProps) {
  const titleId = useId()
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const inFlight = useRef(false)
  const [file, setFile] = useState<File | null>(null)
  const [variantId, setVariantId] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [deleting, setDeleting] = useState<ProductImage | null>(null)
  const ordered = orderedProductImages(images)

  async function run(operation: () => Promise<void>, success: string): Promise<boolean> {
    if (inFlight.current) return false
    inFlight.current = true
    setPending(true)
    setError('')
    setFeedback('')
    try {
      await operation()
      setFeedback(success)
      return true
    } catch {
      setError(messages.productImages.operationError)
      return false
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file) return
    const problem = validateImageFile(file)
    if (problem) {
      setError(problem)
      setFeedback('')
      input.current?.focus()
      return
    }
    const selectedVariant = variants.some((variant) => variant.id === variantId) ? variantId : null
    if (await run(() => onUpload(file, selectedVariant), messages.productImages.addSuccess)) {
      setFile(null)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <section
      aria-labelledby={titleId}
      className="min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]"
    >
      <h2
        id={titleId}
        className="border-b border-[color:var(--admin-color-border)] px-4 py-3 text-sm font-semibold sm:px-5"
      >
        {messages.productImages.title}
      </h2>
      <form
        onSubmit={(event) => void upload(event)}
        className="grid min-w-0 items-end gap-3 border-b border-[color:var(--admin-color-border)] p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:px-5"
      >
        <div className="min-w-0 space-y-1.5">
          <label htmlFor={inputId} className="block text-sm font-medium">
            {messages.productImages.choose}
          </label>
          <input
            ref={input}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={pending}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null)
              setError('')
            }}
            aria-describedby={`${inputId}-hint`}
            className="block w-full min-w-0 text-sm file:mr-2 file:rounded-sm file:border file:border-[color:var(--admin-color-border)] file:bg-[var(--admin-color-background)] file:px-3 file:py-2 file:font-medium"
          />
          <p id={`${inputId}-hint`} className="text-xs text-[color:var(--admin-color-muted)]">
            {messages.productImages.fileHint}
          </p>
        </div>
        <label className="min-w-0 space-y-1.5 text-sm font-medium">
          {messages.productImages.attachNew}
          <select
            value={variants.some((variant) => variant.id === variantId) ? variantId : ''}
            onChange={(event) => setVariantId(event.target.value)}
            disabled={pending}
            className={selectClass}
          >
            <option value="">{messages.productImages.productLevel}</option>
            {variants.map((variant) => (
              <option key={variant.id} value={variant.id}>
                {variant.sku}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={pending || !file}
          className="min-h-10 rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50"
        >
          {pending ? messages.productImages.uploading : messages.productImages.add}
        </button>
      </form>
      {error && (
        <p role="alert" className="px-4 pt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {feedback && (
        <p role="status" className="px-4 pt-3 text-sm text-green-800">
          {feedback}
        </p>
      )}
      {ordered.length === 0 ? (
        <p className="px-4 py-5 text-sm text-[color:var(--admin-color-muted)]">
          {messages.productImages.empty}
        </p>
      ) : (
        <ol className="grid min-w-0 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 sm:px-5">
          {ordered.map((image, index) => (
            <li
              key={image.id}
              className="min-w-0 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)]"
            >
              <div className="aspect-[4/3] bg-[var(--admin-color-background)]">
                <img
                  src={image.url}
                  alt={image.file_name}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="space-y-2 p-3">
                <p className="text-sm font-medium break-words">{image.file_name}</p>
                <select
                  aria-label={messages.productImages.attach(image.file_name)}
                  disabled={pending}
                  value={image.variant_id ?? ''}
                  onChange={(event) =>
                    void run(
                      () => onAssign(image.id, event.target.value || null),
                      messages.productImages.changeSuccess,
                    )
                  }
                  className={selectClass}
                >
                  <option value="">{messages.productImages.productLevel}</option>
                  {variants.map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {variant.sku}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    aria-label={messages.productImages.moveUp(image.file_name)}
                    disabled={pending || index === 0}
                    onClick={() =>
                      void run(() => onMove(image.id, 'up'), messages.productImages.changeSuccess)
                    }
                    className={actionClass}
                  >
                    {messages.productImages.up}
                  </button>
                  <button
                    type="button"
                    aria-label={messages.productImages.moveDown(image.file_name)}
                    disabled={pending || index === ordered.length - 1}
                    onClick={() =>
                      void run(() => onMove(image.id, 'down'), messages.productImages.changeSuccess)
                    }
                    className={actionClass}
                  >
                    {messages.productImages.down}
                  </button>
                  <button
                    type="button"
                    aria-label={messages.productManagement.deleteLabel(image.file_name)}
                    disabled={pending}
                    onClick={() => setDeleting(image)}
                    className={`${actionClass} text-red-700`}
                  >
                    {messages.productManagement.delete}
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {deleting && (
        <ConfirmDeleteDialog
          title={messages.productImages.deleteTitle}
          description={messages.productImages.deleteDescription(deleting.file_name)}
          errorMessage={messages.productImages.deleteError}
          onConfirm={async () => {
            await onRemove(deleting.id)
            setError('')
            setFeedback(messages.productImages.deleteSuccess)
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </section>
  )
}
