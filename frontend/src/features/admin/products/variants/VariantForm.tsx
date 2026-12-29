import { useEffect, useId, useRef, useState, type FormEvent } from 'react'

import { messages } from '@/lib/messages'

import {
  DuplicateVariantSkuError,
  validateVariant,
  variantFormValues,
  type ProductVariant,
  type VariantData,
  type VariantErrors,
  type VariantFormValues,
} from './variant'

interface VariantFormProps {
  variant?: ProductVariant
  onSave: (data: VariantData) => Promise<void>
  onCancel: () => void
}

const fields: { name: keyof VariantFormValues; label: string; numeric?: boolean }[] = [
  { name: 'sku', label: messages.productVariants.sku },
  { name: 'size', label: messages.productVariants.size },
  { name: 'color', label: messages.productVariants.color },
  { name: 'price', label: messages.productVariants.price, numeric: true },
  { name: 'compare_at_price', label: messages.productVariants.comparePrice, numeric: true },
  { name: 'stock', label: messages.productVariants.stock, numeric: true },
  { name: 'weight_g', label: messages.productVariants.weight, numeric: true },
]

export function VariantForm({ variant, onSave, onCancel }: VariantFormProps) {
  const prefix = useId()
  const form = useRef<HTMLFormElement>(null)
  const inFlight = useRef(false)
  const pendingFocus = useRef<keyof VariantFormValues | null>(null)
  const [values, setValues] = useState(() => variantFormValues(variant))
  const [errors, setErrors] = useState<VariantErrors>({})
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    form.current?.querySelector<HTMLInputElement>('input[name="sku"]')?.focus()
  }, [])
  useEffect(() => {
    if (!pending && pendingFocus.current) {
      const input = form.current?.elements.namedItem(pendingFocus.current)
      if (input instanceof HTMLInputElement) input.focus()
      pendingFocus.current = null
    }
  })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current) return
    setFailed(false)
    const result = validateVariant(values, variant?.attributes)
    if (!result.success) {
      pendingFocus.current = Object.keys(result.errors)[0] as keyof VariantFormValues
      setErrors(result.errors)
      return
    }
    inFlight.current = true
    setPending(true)
    setErrors({})
    try {
      await onSave(result.data)
    } catch (error) {
      if (error instanceof DuplicateVariantSkuError) {
        pendingFocus.current = 'sku'
        setErrors({ sku: messages.productVariants.duplicateSku })
      } else setFailed(true)
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <form
      ref={form}
      noValidate
      onSubmit={(event) => void submit(event)}
      className="border-t border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] p-4 sm:p-5"
    >
      <h3 className="text-sm font-semibold">
        {variant ? messages.productVariants.edit : messages.productVariants.add}
      </h3>
      {failed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {messages.productVariants.saveError}
        </p>
      )}
      <fieldset
        disabled={pending}
        className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {fields.map(({ name, label, numeric }) => {
          const id = `${prefix}-${name}`
          return (
            <div key={name} className="min-w-0 space-y-1.5">
              <label htmlFor={id} className="block text-sm font-medium">
                {label}
              </label>
              <input
                id={id}
                name={name}
                inputMode={numeric ? 'numeric' : undefined}
                value={values[name]}
                onChange={(event) =>
                  setValues((current) => ({ ...current, [name]: event.target.value }))
                }
                aria-invalid={Boolean(errors[name])}
                aria-describedby={errors[name] ? `${id}-error` : undefined}
                className="w-full min-w-0 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)] aria-invalid:border-red-600"
              />
              {errors[name] && (
                <p id={`${id}-error`} className="text-xs text-red-700">
                  {errors[name]}
                </p>
              )}
            </div>
          )
        })}
      </fieldset>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className="min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50"
        >
          {messages.productManagement.cancel}
        </button>
        <button
          type="submit"
          disabled={pending}
          className="min-h-10 rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50"
        >
          {pending ? messages.productVariants.saving : messages.productVariants.save}
        </button>
      </div>
    </form>
  )
}
