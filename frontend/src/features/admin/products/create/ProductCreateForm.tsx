import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'

import { messages } from '@/lib/messages'

import {
  createProductSlug,
  defaultProductCreateValues,
  DuplicateProductSlugError,
  validateProductCreate,
  type ProductCreateData,
  type ProductCreateOptions,
  type ProductCreateValues,
} from './productCreate'

interface ProductCreateFormProps extends ProductCreateOptions {
  initialValues?: ProductCreateValues
  onCreate: (data: ProductCreateData) => Promise<void>
  onCancel: () => void
}

const fieldClass =
  'w-full min-w-0 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-3 py-2.5 text-sm text-[color:var(--admin-color-text)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)] aria-invalid:border-red-600 disabled:opacity-60'

function Field({
  id,
  label,
  error,
  children,
  wide = false,
}: {
  id: string
  label: string
  error?: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <div className={`min-w-0 space-y-1.5 ${wide ? 'sm:col-span-2' : ''}`}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}

export function ProductCreateForm({
  initialValues,
  categories,
  brands,
  onCreate,
  onCancel,
}: ProductCreateFormProps) {
  const prefix = useId()
  const slugEdited = useRef(Boolean(initialValues))
  const submitting = useRef(false)
  const pendingFocus = useRef<keyof ProductCreateValues | null>(null)
  const {
    register,
    control,
    setValue,
    getValues,
    setError,
    clearErrors,
    setFocus,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProductCreateValues>({
    defaultValues: initialValues ?? defaultProductCreateValues,
  })
  const type = useWatch({ control, name: 'type' })
  const matchingCategories = categories.filter((category) => category.type === type)
  const nameInput = register('name')
  const slugInput = register('slug')

  useEffect(() => {
    if (!isSubmitting && pendingFocus.current) {
      setFocus(pendingFocus.current)
      pendingFocus.current = null
    }
  })

  function field(name: keyof ProductCreateValues) {
    const id = `${prefix}-${name}`
    const error = errors[name]?.message
    return {
      id,
      'aria-invalid': Boolean(error),
      'aria-describedby': error ? `${id}-error` : undefined,
    }
  }

  async function save(values: ProductCreateValues) {
    clearErrors()
    const result = validateProductCreate(values, { categories, brands })
    if (!result.success) {
      const entries = Object.entries(result.errors) as [keyof ProductCreateValues, string][]
      for (const [name, message] of entries) setError(name, { type: 'validate', message })
      pendingFocus.current = entries[0]?.[0] ?? null
      return
    }

    try {
      await onCreate(result.data)
    } catch (error) {
      if (error instanceof DuplicateProductSlugError) {
        setError('slug', { type: 'server', message: messages.productCreate.duplicateSlug })
        pendingFocus.current = 'slug'
      } else {
        setError('root', { type: 'server', message: messages.productCreate.saveError })
      }
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (submitting.current) {
      event.preventDefault()
      return
    }
    submitting.current = true
    void handleSubmit(save)(event).finally(() => {
      submitting.current = false
    })
  }

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      className="max-w-4xl overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]"
    >
      <h2 className="border-b border-[color:var(--admin-color-border)] px-4 py-3.5 text-sm font-semibold sm:px-6">
        {messages.productCreate.information}
      </h2>
      {errors.root?.message && (
        <p
          role="alert"
          className="mx-4 mt-4 rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-6"
        >
          {errors.root.message}
        </p>
      )}
      <fieldset
        disabled={isSubmitting}
        className="grid min-w-0 gap-x-5 gap-y-5 px-4 py-5 sm:grid-cols-2 sm:px-6"
      >
        <Field
          id={field('name').id}
          label={messages.productCreate.name}
          error={errors.name?.message}
          wide
        >
          <input
            {...field('name')}
            required
            className={fieldClass}
            {...nameInput}
            onChange={(event) => {
              void nameInput.onChange(event)
              if (!slugEdited.current) setValue('slug', createProductSlug(event.target.value))
            }}
          />
        </Field>
        <Field
          id={field('slug').id}
          label={messages.productCreate.slug}
          error={errors.slug?.message}
          wide
        >
          <input
            {...field('slug')}
            required
            className={`${fieldClass} font-mono`}
            {...slugInput}
            onChange={(event) => {
              slugEdited.current = event.target.value.trim() !== ''
              void slugInput.onChange(event)
            }}
          />
        </Field>
        <Field
          id={field('type').id}
          label={messages.productCreate.type}
          error={errors.type?.message}
        >
          <select
            {...field('type')}
            required
            className={fieldClass}
            {...register('type', {
              onChange: (event) => {
                if (
                  !categories.some(
                    (category) =>
                      category.id === getValues('category_id') &&
                      category.type === event.target.value,
                  )
                )
                  setValue('category_id', '')
              },
            })}
          >
            {Object.entries(messages.productCreate.typeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id={field('category_id').id}
          label={messages.productCreate.category}
          error={errors.category_id?.message}
        >
          <select
            {...field('category_id')}
            required
            className={fieldClass}
            {...register('category_id')}
          >
            <option value="">{messages.productCreate.selectCategory}</option>
            {matchingCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id={field('brand_id').id}
          label={messages.productCreate.brand}
          error={errors.brand_id?.message}
        >
          <select {...field('brand_id')} required className={fieldClass} {...register('brand_id')}>
            <option value="">{messages.productCreate.selectBrand}</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id={field('is_active').id}
          label={messages.productCreate.status}
          error={errors.is_active?.message}
        >
          <Controller
            control={control}
            name="is_active"
            render={({ field: input }) => (
              <select
                {...field('is_active')}
                ref={input.ref}
                name={input.name}
                value={input.value ? 'active' : 'inactive'}
                onBlur={input.onBlur}
                onChange={(event) => input.onChange(event.target.value === 'active')}
                className={fieldClass}
              >
                <option value="inactive">{messages.productCreate.inactive}</option>
                <option value="active">{messages.productCreate.active}</option>
              </select>
            )}
          />
        </Field>
        <Field
          id={field('description').id}
          label={messages.productCreate.description}
          error={errors.description?.message}
          wide
        >
          <textarea
            {...field('description')}
            rows={4}
            className={`${fieldClass} resize-y`}
            {...register('description')}
          />
        </Field>
        <p className="text-sm text-[color:var(--admin-color-muted)] sm:col-span-2">
          {messages.productCreate.variantNote}
        </p>
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2 border-t border-[color:var(--admin-color-border)] px-4 py-4 sm:px-6">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-4 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-50"
        >
          {messages.productCreate.cancel}
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="min-h-10 rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--admin-color-focus)] disabled:opacity-60"
        >
          {isSubmitting ? messages.productCreate.saving : messages.productCreate.save}
        </button>
      </div>
    </form>
  )
}
