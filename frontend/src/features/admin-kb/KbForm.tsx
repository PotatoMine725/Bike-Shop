import { useId, useState, type FormEvent } from 'react'

import { messages } from '@/lib/messages'

import { kbErrorMessage } from './errors'
import { field, primaryButton, secondaryButton } from './styles'
import {
  KB_CONTENT_MAX,
  KB_TITLE_MAX,
  kbSourceTypes,
  type KbDocument,
  type KbDocumentCreate,
  type KbSourceType,
} from './types'

interface KbFormProps {
  /** The document being edited, or null to create one. */
  document: KbDocument | null
  onSubmit: (values: KbDocumentCreate) => Promise<void>
  onCancel: () => void
}

interface FieldErrors {
  title?: string
  content?: string
}

const number = new Intl.NumberFormat('vi-VN')

export function KbForm({ document, onSubmit, onCancel }: KbFormProps) {
  const m = messages.adminKb
  const [sourceType, setSourceType] = useState<KbSourceType>(document?.source_type ?? 'faq')
  const [title, setTitle] = useState(document?.title ?? '')
  const [content, setContent] = useState(document?.content ?? '')
  const [isActive, setIsActive] = useState(document?.is_active ?? true)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [submitError, setSubmitError] = useState('')
  const [pending, setPending] = useState(false)
  const ids = { title: useId(), content: useId(), titleError: useId(), contentError: useId() }
  const heading = document ? m.formEdit : m.formAdd

  function validate(trimmedTitle: string, trimmedContent: string): FieldErrors {
    const next: FieldErrors = {}
    if (!trimmedTitle) next.title = m.titleRequired
    else if (trimmedTitle.length > KB_TITLE_MAX) next.title = m.titleTooLong
    if (!trimmedContent) next.content = m.contentRequired
    else if (trimmedContent.length > KB_CONTENT_MAX) next.content = m.contentTooLong
    return next
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const trimmedTitle = title.trim()
    const trimmedContent = content.trim()
    const found = validate(trimmedTitle, trimmedContent)
    setErrors(found)
    setSubmitError('')
    if (found.title || found.content) return
    setPending(true)
    try {
      await onSubmit({
        source_type: sourceType,
        title: trimmedTitle,
        content: trimmedContent,
        is_active: isActive,
      })
    } catch (error) {
      setSubmitError(kbErrorMessage(error))
      setPending(false)
    }
  }

  return (
    <form
      aria-label={heading}
      noValidate
      onSubmit={(event) => void submit(event)}
      className="grid gap-4 border-b border-[color:var(--admin-color-border)] p-4"
    >
      <h2 className="text-base font-semibold">{heading}</h2>
      {!document && (
        <label className="max-w-xs text-xs font-semibold text-[color:var(--admin-color-muted)]">
          {m.fieldType}
          <select
            value={sourceType}
            onChange={(event) => setSourceType(event.target.value as KbSourceType)}
            className={field}
          >
            {kbSourceTypes.map((type) => (
              <option key={type} value={type}>
                {m.types[type]}
              </option>
            ))}
          </select>
        </label>
      )}
      <div>
        <label
          htmlFor={ids.title}
          className="text-xs font-semibold text-[color:var(--admin-color-muted)]"
        >
          {m.fieldTitle}
        </label>
        <input
          id={ids.title}
          type="text"
          value={title}
          aria-invalid={Boolean(errors.title)}
          aria-describedby={errors.title ? ids.titleError : undefined}
          onChange={(event) => setTitle(event.target.value)}
          className={field}
        />
        {errors.title && (
          <p id={ids.titleError} className="mt-1 text-xs text-red-700">
            {errors.title}
          </p>
        )}
      </div>
      <div>
        <label
          htmlFor={ids.content}
          className="text-xs font-semibold text-[color:var(--admin-color-muted)]"
        >
          {m.fieldContent}
        </label>
        <textarea
          id={ids.content}
          rows={10}
          value={content}
          aria-invalid={Boolean(errors.content)}
          aria-describedby={errors.content ? ids.contentError : undefined}
          onChange={(event) => setContent(event.target.value)}
          className={`${field} py-2 font-mono`}
        />
        <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs">
          {errors.content ? (
            <p id={ids.contentError} className="text-red-700">
              {errors.content}
            </p>
          ) : (
            <span />
          )}
          <span className="tabular-nums text-[color:var(--admin-color-muted)]">
            {m.counter(number.format(content.length), number.format(KB_CONTENT_MAX))}
          </span>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(event) => setIsActive(event.target.checked)}
          className="size-4 accent-[var(--admin-color-accent)]"
        />
        {m.fieldActive}
      </label>
      {submitError && (
        <p role="alert" className="text-sm text-red-700">
          {submitError}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? m.saving : m.save}
        </button>
        <button type="button" disabled={pending} onClick={onCancel} className={secondaryButton}>
          {m.cancel}
        </button>
      </div>
    </form>
  )
}
