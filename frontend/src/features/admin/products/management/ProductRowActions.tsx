import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { messages } from '@/lib/messages'

import { ConfirmDeleteDialog } from './ConfirmDeleteDialog'

interface ProductRowActionsProps {
  product: { id: string; name: string; is_active: boolean }
  editHref: string
  onToggle: (id: string, active: boolean) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onFeedback?: (message: string) => void
}

const actionClass =
  'inline-flex min-h-9 items-center rounded-sm px-2 text-xs font-medium whitespace-nowrap hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50'

export function ProductRowActions({
  product,
  editHref,
  onToggle,
  onDelete,
  onFeedback,
}: ProductRowActionsProps) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [toggling, setToggling] = useState(false)
  const [error, setError] = useState(false)
  const [success, setSuccess] = useState(false)
  const inFlight = useRef(false)

  async function toggle() {
    if (inFlight.current) return
    inFlight.current = true
    setToggling(true)
    setError(false)
    setSuccess(false)
    try {
      await onToggle(product.id, !product.is_active)
      if (onFeedback) onFeedback(messages.productManagement.statusSuccess)
      else setSuccess(true)
    } catch {
      setError(true)
    } finally {
      inFlight.current = false
      setToggling(false)
    }
  }

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1">
        <Link
          to={editHref}
          aria-label={messages.productManagement.editLabel(product.name)}
          className={`${actionClass} text-[color:var(--admin-color-accent)]`}
        >
          {messages.productManagement.edit}
        </Link>
        <button
          type="button"
          aria-label={messages.productManagement.toggleLabel(product.name, product.is_active)}
          disabled={toggling}
          onClick={() => void toggle()}
          className={actionClass}
        >
          {toggling
            ? messages.productManagement.processing
            : product.is_active
              ? messages.productManagement.disable
              : messages.productManagement.enable}
        </button>
        <button
          type="button"
          aria-label={messages.productManagement.deleteLabel(product.name)}
          disabled={toggling}
          onClick={() => setConfirmDelete(true)}
          className={`${actionClass} text-red-700`}
        >
          {messages.productManagement.delete}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {messages.productManagement.statusError}
        </p>
      )}
      {success && (
        <p role="status" className="mt-1 text-xs text-green-800">
          {messages.productManagement.statusSuccess}
        </p>
      )}
      {confirmDelete && (
        <ConfirmDeleteDialog
          title={messages.productManagement.deleteTitle}
          description={messages.productManagement.deleteDescription(product.name)}
          errorMessage={messages.productManagement.deleteError}
          onConfirm={() => onDelete(product.id)}
          onClose={() => setConfirmDelete(false)}
        />
      )}
    </div>
  )
}
