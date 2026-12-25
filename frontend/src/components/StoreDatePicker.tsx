import { useEffect, useMemo, useRef, useState } from 'react'

import { messages } from '@/lib/messages'

interface StoreDatePickerProps {
  id: string
  label?: string
  value: string
  onChange: (isoDate: string) => void
  required?: boolean
  maxDate?: string
}

type PickerView = 'days' | 'months' | 'years'

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const

const MONTH_LABELS = Array.from({ length: 12 }, (_, idx) => `Tháng ${idx + 1}`)

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  if (month < 0 || month > 11 || day < 1 || day > 31) return null
  return { year, month, day }
}

function toIsoDate(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  return `${year}-${mm}-${dd}`
}

function formatDisplayDate(iso: string): string {
  const parsed = parseIsoDate(iso)
  if (!parsed) return ''
  return `${String(parsed.day).padStart(2, '0')}/${String(parsed.month + 1).padStart(2, '0')}/${parsed.year}`
}

export function StoreDatePicker({
  id,
  label = messages.dateOfBirth,
  value,
  onChange,
  required = false,
  maxDate,
}: StoreDatePickerProps) {
  const today = useMemo(() => {
    const now = new Date()
    return {
      year: now.getFullYear(),
      month: now.getMonth(),
      day: now.getDate(),
      iso: toIsoDate(now.getFullYear(), now.getMonth(), now.getDate()),
    }
  }, [])

  const effectiveMax = maxDate ?? today.iso
  const maxYear = parseIsoDate(effectiveMax)?.year ?? today.year
  const parsedValue = parseIsoDate(value)

  const [open, setOpen] = useState(false)
  const [viewMode, setViewMode] = useState<PickerView>('days')
  const [viewYear, setViewYear] = useState(() => parsedValue?.year ?? 2000)
  const [viewMonth, setViewMonth] = useState(() => parsedValue?.month ?? 0)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const years = useMemo(() => {
    const list: number[] = []
    for (let y = maxYear; y >= 1940; y -= 1) {
      list.push(y)
    }
    return list
  }, [maxYear])

  useEffect(() => {
    if (!open) return
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  function handleToggle() {
    if (!open) {
      if (parsedValue) {
        setViewYear(parsedValue.year)
        setViewMonth(parsedValue.month)
      }
      setViewMode('days')
    }
    setOpen((prev) => !prev)
  }

  function handleClose() {
    setOpen(false)
    triggerRef.current?.focus()
  }

  function handlePrevMonth() {
    setViewMode('days')
    if (viewMonth === 0) {
      setViewMonth(11)
      setViewYear((y) => Math.max(1940, y - 1))
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  function handleNextMonth() {
    setViewMode('days')
    if (viewMonth === 11) {
      if (viewYear < maxYear) {
        setViewMonth(0)
        setViewYear((y) => y + 1)
      }
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay()
    const leadingBlanks = (firstDay + 6) % 7
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    const cells: (number | null)[] = []
    for (let i = 0; i < leadingBlanks; i += 1) cells.push(null)
    for (let d = 1; d <= daysInMonth; d += 1) cells.push(d)
    return cells
  }, [viewYear, viewMonth])

  const displayText = formatDisplayDate(value)

  return (
    <div ref={containerRef} className="relative mt-1.5">
      <input
        id={id}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        required={required}
        max={effectiveMax}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="sr-only"
      />

      <button
        ref={triggerRef}
        type="button"
        aria-label={`${label}: ${displayText || messages.datePickerPlaceholder}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-required={required}
        onClick={handleToggle}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 py-2.5 text-left text-base transition-colors hover:border-orange-500 focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none sm:text-sm"
      >
        <span
          className={`tabular-nums ${
            displayText ? 'font-medium text-neutral-900' : 'text-neutral-400'
          }`}
        >
          {displayText || messages.datePickerPlaceholder}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={`h-4 w-4 shrink-0 transition-colors ${
            open ? 'text-orange-500' : 'text-neutral-500'
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
        </svg>
      </button>

      {open && (
        <>
          <div
            aria-hidden="true"
            onClick={handleClose}
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs sm:hidden"
          />
          <div
            role="dialog"
            aria-label={label}
            className="fixed inset-x-4 top-1/2 z-50 mx-auto w-auto max-w-[340px] -translate-y-1/2 rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xl shadow-neutral-950/20 sm:absolute sm:inset-x-auto sm:top-full sm:left-0 sm:mx-0 sm:mt-2 sm:w-[328px] sm:translate-y-0"
          >
            {/* Header: Prev / Month toggle / Year toggle / Next */}
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                aria-label={messages.datePickerPrevMonth}
                onClick={handlePrevMonth}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-base font-bold text-neutral-700 transition-colors hover:border-orange-500 hover:text-orange-600"
              >
                ‹
              </button>

              <div className="flex flex-1 items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewMode((m) => (m === 'months' ? 'days' : 'months'))}
                  className={`inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border px-2.5 text-xs font-bold whitespace-nowrap transition-colors ${
                    viewMode === 'months'
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-900 hover:border-orange-500'
                  }`}
                >
                  <span>{MONTH_LABELS[viewMonth]}</span>
                  <span aria-hidden="true" className="text-[10px] opacity-70">
                    {viewMode === 'months' ? '▴' : '▾'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode((m) => (m === 'years' ? 'days' : 'years'))}
                  className={`inline-flex h-9 items-center justify-center gap-1 rounded-lg border px-3 text-xs font-bold tabular-nums whitespace-nowrap transition-colors ${
                    viewMode === 'years'
                      ? 'border-neutral-950 bg-neutral-950 text-white'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-900 hover:border-orange-500'
                  }`}
                >
                  <span>{viewYear}</span>
                  <span aria-hidden="true" className="text-[10px] opacity-70">
                    {viewMode === 'years' ? '▴' : '▾'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                aria-label={messages.datePickerNextMonth}
                onClick={handleNextMonth}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-base font-bold text-neutral-700 transition-colors hover:border-orange-500 hover:text-orange-600"
              >
                ›
              </button>
            </div>

            {/* Body: Days / Months / Years grid */}
            {viewMode === 'months' && (
              <div className="mt-3 grid grid-cols-3 gap-2 py-1">
                {MONTH_LABELS.map((monthLabel, idx) => {
                  const isActive = idx === viewMonth
                  return (
                    <button
                      key={monthLabel}
                      type="button"
                      onClick={() => {
                        setViewMonth(idx)
                        setViewMode('days')
                      }}
                      className={`h-10 rounded-xl text-xs font-bold transition-colors ${
                        isActive
                          ? 'bg-orange-500 text-white shadow-xs'
                          : 'border border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-orange-500 hover:text-orange-600'
                      }`}
                    >
                      {monthLabel}
                    </button>
                  )
                })}
              </div>
            )}

            {viewMode === 'years' && (
              <div className="mt-3 grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto pr-1">
                {years.map((year) => {
                  const isActive = year === viewYear
                  return (
                    <button
                      key={year}
                      type="button"
                      onClick={() => {
                        setViewYear(year)
                        setViewMode('days')
                      }}
                      className={`h-9 rounded-lg text-xs font-bold tabular-nums transition-colors ${
                        isActive
                          ? 'bg-orange-500 text-white shadow-xs'
                          : 'border border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-orange-500 hover:text-orange-600'
                      }`}
                    >
                      {year}
                    </button>
                  )
                })}
              </div>
            )}

            {viewMode === 'days' && (
              <>
                <div className="mt-3 grid grid-cols-7 text-center text-[11px] font-bold text-neutral-400">
                  {WEEKDAYS.map((dayName) => (
                    <span key={dayName} className="py-1">
                      {dayName}
                    </span>
                  ))}
                </div>

                <div className="mt-1 grid grid-cols-7 gap-1">
                  {calendarCells.map((day, index) => {
                    if (day === null) {
                      return <span key={`blank-${index}`} aria-hidden="true" />
                    }
                    const cellIso = toIsoDate(viewYear, viewMonth, day)
                    const isSelected = cellIso === value
                    const isToday = cellIso === today.iso
                    const isDisabled = cellIso > effectiveMax

                    return (
                      <button
                        key={cellIso}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          onChange(cellIso)
                          handleClose()
                        }}
                        className={`flex h-9 w-full items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                          isSelected
                            ? 'bg-orange-500 font-black text-white shadow-xs'
                            : isToday
                              ? 'border border-neutral-900 bg-neutral-50 font-bold text-neutral-950 hover:border-orange-500 hover:text-orange-600'
                              : 'text-neutral-800 hover:bg-neutral-100'
                        } disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent`}
                      >
                        {day}
                      </button>
                    )
                  })}
                </div>
              </>
            )}

            {/* Footer actions */}
            <div className="mt-3 flex items-center justify-between border-t border-neutral-100 pt-2.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  onChange('')
                  handleClose()
                }}
                className="rounded-md px-2.5 py-1.5 font-semibold text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
              >
                {messages.datePickerClear}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-md bg-neutral-950 px-3 py-1.5 font-bold text-white transition-colors hover:bg-orange-500"
              >
                {messages.datePickerClose}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
