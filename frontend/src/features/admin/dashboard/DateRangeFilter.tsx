import { type FormEvent, useId, useRef, useState } from 'react'

import { messages } from '@/lib/messages'

import type { DateRange } from './types'

interface DateRangeFilterProps {
  range: DateRange
  onApply: (range: DateRange) => void
}

type RangeError = 'required' | 'reversed' | null

const inputClassName =
  'mt-1 block min-h-11 w-full min-w-0 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-3 text-sm text-[color:var(--admin-color-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color:var(--admin-color-focus)] aria-[invalid=true]:border-red-600 sm:w-40'

export function DateRangeFilter({ range, onApply }: DateRangeFilterProps) {
  const [draft, setDraft] = useState(range)
  const [error, setError] = useState<RangeError>(null)
  const id = useId()
  const errorId = `${id}-error`
  const fromInput = useRef<HTMLInputElement>(null)
  const toInput = useRef<HTMLInputElement>(null)
  const fromInvalid = error === 'reversed' || (error === 'required' && !draft.from)
  const toInvalid = error === 'reversed' || (error === 'required' && !draft.to)

  function changeDate(field: keyof DateRange, value: string) {
    setDraft((current) => ({ ...current, [field]: value }))
    setError(null)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!draft.from || !draft.to) {
      setError('required')
      const missingInput = draft.from ? toInput : fromInput
      missingInput.current?.focus()
      return
    }

    if (draft.from > draft.to) {
      setError('reversed')
      fromInput.current?.focus()
      return
    }

    setError(null)
    onApply(draft)
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="w-full sm:w-auto">
      <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
        <label
          htmlFor={`${id}-from`}
          className="text-xs font-medium text-[color:var(--admin-color-muted)]"
        >
          {messages.adminStatsFromDate}
          <input
            id={`${id}-from`}
            ref={fromInput}
            type="date"
            required
            value={draft.from}
            aria-invalid={fromInvalid}
            aria-describedby={fromInvalid ? errorId : undefined}
            onChange={(event) => changeDate('from', event.target.value)}
            className={inputClassName}
          />
        </label>
        <label
          htmlFor={`${id}-to`}
          className="text-xs font-medium text-[color:var(--admin-color-muted)]"
        >
          {messages.adminStatsToDate}
          <input
            id={`${id}-to`}
            ref={toInput}
            type="date"
            required
            value={draft.to}
            aria-invalid={toInvalid}
            aria-describedby={toInvalid ? errorId : undefined}
            onChange={(event) => changeDate('to', event.target.value)}
            className={inputClassName}
          />
        </label>
        <button
          type="submit"
          className="min-h-11 rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)]"
        >
          {messages.adminStatsApply}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-2 text-sm text-red-700">
          {error === 'required'
            ? messages.adminStatsRangeRequired
            : messages.adminStatsRangeReversed}
        </p>
      )}
    </form>
  )
}
