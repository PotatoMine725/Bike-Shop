import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { messages } from '@/lib/messages'

interface ConfirmDeleteDialogProps {
  title: string
  description: string
  errorMessage: string
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function ConfirmDeleteDialog({
  title,
  description,
  errorMessage,
  onConfirm,
  onClose,
}: ConfirmDeleteDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const cancelButton = useRef<HTMLButtonElement>(null)
  const confirmButton = useRef<HTMLButtonElement>(null)
  const inFlight = useRef(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const previous = document.activeElement
    cancelButton.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus()
      } else {
        document.querySelector<HTMLElement>('main[tabindex="-1"], main')?.focus()
      }
    }
  }, [])

  async function confirm() {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setFailed(false)
    try {
      await onConfirm()
      onClose()
    } catch {
      setFailed(true)
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={pending}
        tabIndex={-1}
        className="w-full max-w-md rounded-sm border border-neutral-200 bg-white p-5 text-neutral-900 shadow-lg"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !pending) {
            event.preventDefault()
            onClose()
          }
          if (event.key === 'Tab') {
            event.preventDefault()
            if (!pending) {
              const target =
                document.activeElement === cancelButton.current
                  ? confirmButton.current
                  : cancelButton.current
              target?.focus()
            }
          }
        }}
      >
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <p id={descriptionId} className="mt-2 text-sm text-neutral-600">
          {description}
        </p>
        {failed && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {errorMessage}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            ref={cancelButton}
            type="button"
            disabled={pending}
            onClick={onClose}
            className="min-h-10 rounded-sm border border-neutral-300 px-4 text-sm font-medium hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-800 disabled:opacity-50"
          >
            {messages.productManagement.cancel}
          </button>
          <button
            ref={confirmButton}
            type="button"
            disabled={pending}
            onClick={() => void confirm()}
            className="min-h-10 rounded-sm bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800 disabled:opacity-50"
          >
            {pending ? messages.productManagement.processing : messages.productManagement.delete}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
