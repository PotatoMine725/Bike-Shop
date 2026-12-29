import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { messages } from '@/lib/messages'

import { kbErrorMessage } from './errors'
import type { KbDocument } from './types'

interface KbDeleteDialogProps {
  document: KbDocument
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function KbDeleteDialog({ document: doc, onConfirm, onClose }: KbDeleteDialogProps) {
  const m = messages.adminKb
  const titleId = useId()
  const descriptionId = useId()
  const cancel = useRef<HTMLButtonElement>(null)
  const confirm = useRef<HTMLButtonElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const previous = window.document.activeElement
    cancel.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])

  async function submit() {
    if (pending) return
    setPending(true)
    setError('')
    try {
      await onConfirm()
      onClose()
    } catch (failure) {
      setError(kbErrorMessage(failure))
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
        className="w-full max-w-md rounded-sm border border-neutral-200 bg-white p-5 text-neutral-900 shadow-lg"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !pending) {
            event.preventDefault()
            onClose()
          }
          if (event.key === 'Tab') {
            event.preventDefault()
            if (!pending) {
              ;(window.document.activeElement === cancel.current
                ? confirm.current
                : cancel.current
              )?.focus()
            }
          }
        }}
      >
        <h2 id={titleId} className="text-lg font-semibold">
          {m.deleteTitle}
        </h2>
        <p id={descriptionId} className="mt-2 text-sm text-neutral-600">
          {m.deleteDescription(doc.title)}
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            ref={cancel}
            type="button"
            disabled={pending}
            onClick={onClose}
            className="min-h-10 rounded-sm border border-neutral-300 px-4 text-sm font-medium hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-800 disabled:opacity-50"
          >
            {m.cancel}
          </button>
          <button
            ref={confirm}
            type="button"
            disabled={pending}
            onClick={() => void submit()}
            className="min-h-10 rounded-sm bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800 disabled:opacity-50"
          >
            {pending ? m.processing : m.deleteConfirm}
          </button>
        </div>
      </div>
    </div>,
    window.document.body,
  )
}
