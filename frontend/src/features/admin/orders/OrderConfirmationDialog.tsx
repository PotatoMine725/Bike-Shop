import { orderErrorMessage } from './orderErrors'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { messages } from '@/lib/messages'

interface OrderConfirmationDialogProps {
  title: string
  description: string
  confirmLabel: string
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function OrderConfirmationDialog({
  title,
  description,
  confirmLabel,
  onConfirm,
  onClose,
}: OrderConfirmationDialogProps) {
  const m = messages.adminOrderManagement
  const titleId = useId(),
    descriptionId = useId()
  const dialog = useRef<HTMLDivElement>(null),
    cancel = useRef<HTMLButtonElement>(null),
    confirm = useRef<HTMLButtonElement>(null),
    inFlight = useRef(false)
  const [pending, setPending] = useState(false),
    [failed, setFailed] = useState('')
  useEffect(() => {
    const previous = document.activeElement
    cancel.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  useEffect(() => {
    if (pending) dialog.current?.focus()
    else if (failed) confirm.current?.focus()
  }, [pending, failed])
  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.defaultPrevented && !inFlight.current) {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [onClose])

  async function submit() {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setFailed('')
    try {
      await onConfirm()
      onClose()
    } catch (cause) {
      setFailed(orderErrorMessage(cause))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        ref={dialog}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={pending}
        tabIndex={-1}
        className="w-full max-w-md rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] p-5 text-[color:var(--admin-color-text)] shadow-lg"
        onKeyDown={(event) => {
          if (event.key === 'Tab') {
            event.preventDefault()
            if (!pending)
              (document.activeElement === cancel.current
                ? confirm.current
                : cancel.current
              )?.focus()
          }
        }}
      >
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <p id={descriptionId} className="mt-2 text-sm text-[color:var(--admin-color-muted)]">
          {description}
        </p>
        {failed && (
          <p role="alert" className="mt-3 text-sm text-[color:var(--admin-color-danger)]">
            {failed}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            ref={cancel}
            type="button"
            disabled={pending}
            onClick={onClose}
            className="min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-4 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)] disabled:opacity-50"
          >
            {m.goBack}
          </button>
          <button
            ref={confirm}
            type="button"
            disabled={pending}
            onClick={() => void submit()}
            className="min-h-10 rounded-sm bg-[color:var(--admin-color-danger)] px-4 text-sm font-semibold text-white hover:bg-[color:var(--admin-color-danger-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)] disabled:opacity-50"
          >
            {pending ? m.processing : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.querySelector('.admin-shell') ?? document.body,
  )
}
