import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from 'react'

export interface StoreSelectOption {
  value: string
  label: string
}

interface StoreSelectProps {
  id: string
  label: string
  value: string
  options: readonly StoreSelectOption[]
  onChange: (value: string) => void
  className?: string
  buttonClassName?: string
}

export function StoreSelect({
  id,
  label,
  value,
  options,
  onChange,
  className = '',
  buttonClassName = '',
}: StoreSelectProps) {
  const [open, setOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  )
  const selectedLabel = options[selectedIndex]?.label ?? options[0]?.label ?? ''
  const listboxId = `${id}-listbox`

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

  function openMenu(initialIndex = selectedIndex) {
    setHighlightedIndex(initialIndex)
    setOpen(true)
  }

  function selectOption(index: number) {
    const option = options[index]
    if (!option) return
    onChange(option.value)
    setOpen(false)
    triggerRef.current?.focus()
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (options.length === 0) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) {
        openMenu(selectedIndex)
      } else {
        setHighlightedIndex((prev) => (prev + 1) % options.length)
      }
      return
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        openMenu(selectedIndex)
      } else {
        setHighlightedIndex((prev) => (prev - 1 + options.length) % options.length)
      }
      return
    }

    if (event.key === 'Home' && open) {
      event.preventDefault()
      setHighlightedIndex(0)
      return
    }

    if (event.key === 'End' && open) {
      event.preventDefault()
      setHighlightedIndex(options.length - 1)
      return
    }

    if ((event.key === 'Enter' || event.key === ' ') && open) {
      event.preventDefault()
      selectOption(highlightedIndex)
      return
    }

    if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
    }
  }

  const activeOptionId = open && options[highlightedIndex] ? `${id}-option-${highlightedIndex}` : undefined

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <select
        id={id}
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="sr-only"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <button
        ref={triggerRef}
        type="button"
        aria-label={selectedLabel ? `${label}: ${selectedLabel}` : label}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        onClick={() => (open ? setOpen(false) : openMenu(selectedIndex))}
        onKeyDown={handleTriggerKeyDown}
        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 py-2.5 text-sm font-semibold text-neutral-900 transition-colors hover:border-orange-500 focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none ${buttonClassName}`}
      >
        <span className="truncate">{selectedLabel}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-150 ${
            open ? 'rotate-180 text-orange-500' : ''
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1.5 shadow-xl shadow-neutral-950/12"
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === value
            const isHighlighted = index === highlightedIndex
            return (
              <div
                key={opt.value}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => selectOption(index)}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                  isSelected
                    ? 'bg-neutral-950 text-white'
                    : isHighlighted
                      ? 'bg-neutral-100 text-neutral-950'
                      : 'text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-orange-500"
                  />
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
