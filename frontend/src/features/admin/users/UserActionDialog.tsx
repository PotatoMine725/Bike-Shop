import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { messages } from '@/lib/messages'
import type { AdminUser, AdminUserPatch } from './types'

export interface UserAction {
  user: AdminUser
  patch: AdminUserPatch
}
interface UserActionDialogProps {
  action: UserAction
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function UserActionDialog({ action, onConfirm, onClose }: UserActionDialogProps) {
  const m = messages.adminUserManagement
  const { user, patch } = action
  const isRole = 'role' in patch
  const title = isRole ? m.roleTitle : patch.is_active ? m.unlockTitle : m.lockTitle
  const description = isRole
    ? m.roleDescription(user.username, m.roles[patch.role])
    : patch.is_active
      ? m.unlockDescription(user.username)
      : m.lockDescription(user.username)
  const titleId = useId(),
    descriptionId = useId()
  const dialog = useRef<HTMLDivElement>(null),
    cancel = useRef<HTMLButtonElement>(null),
    confirm = useRef<HTMLButtonElement>(null),
    inFlight = useRef(false)
  const [pending, setPending] = useState(false),
    [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const previous = document.activeElement
    const overlay = dialog.current?.parentElement
    const background = Array.from(document.body.children).filter(
      (element) => element !== overlay && !element.hasAttribute('inert'),
    )
    cancel.current?.focus()
    for (const element of background) element.setAttribute('inert', '')
    return () => {
      for (const element of background) element.removeAttribute('inert')
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  useEffect(() => {
    if (pending) dialog.current?.focus()
    else if (failed) confirm.current?.focus()
  }, [pending, failed])
  async function submit() {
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
        ref={dialog}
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
        <p id={descriptionId} className="mt-2 text-sm text-neutral-600">
          {description}
        </p>
        {failed && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {m.updateError}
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
            className={`min-h-10 rounded-sm px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 ${!isRole && !patch.is_active ? 'bg-red-700 hover:bg-red-800 focus-visible:outline-red-800' : 'bg-orange-700 hover:bg-orange-800 focus-visible:outline-orange-800'}`}
          >
            {pending ? m.processing : m.confirm}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
