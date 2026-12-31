import { type FormEvent, useState } from 'react'

import { ApiError } from '@/api/client'
import { messages } from '@/lib/messages'

import {
  couponToFormValues,
  defaultCouponFormValues,
  validateCouponForm,
  type CouponFormErrors,
  type CouponFormValues,
} from './couponValidation'
import type { AdminCoupon, CouponCreatePayload, CouponPatchPayload, CouponType } from './types'

const inputClass =
  'mt-1 w-full min-h-10 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)] disabled:cursor-not-allowed disabled:opacity-60'

interface CouponFormProps {
  coupon?: AdminCoupon
  onSubmitCreate: (payload: CouponCreatePayload) => Promise<void>
  onSubmitUpdate: (id: number, payload: CouponPatchPayload) => Promise<void>
  onCancel: () => void
}

export function CouponForm({
  coupon,
  onSubmitCreate,
  onSubmitUpdate,
  onCancel,
}: CouponFormProps) {
  const mode = coupon ? 'edit' : 'create'
  const [values, setValues] = useState<CouponFormValues>(() =>
    coupon ? couponToFormValues(coupon) : defaultCouponFormValues,
  )
  const [errors, setErrors] = useState<CouponFormErrors>({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setFormError('')
    const validation = validateCouponForm(values, mode)
    if (!validation.success) {
      setErrors(validation.errors)
      return
    }
    setErrors({})
    setIsSubmitting(true)
    try {
      if (coupon) {
        const { code: _ignored, ...patchPayload } = validation.data
        void _ignored
        await onSubmitUpdate(coupon.id, patchPayload)
      } else {
        await onSubmitCreate(validation.data)
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        if (error.code === 'coupon_code_taken') {
          setErrors({ code: messages.adminCoupon.errors.codeTaken })
          return
        }
        if (error.code === 'coupon_max_uses_below_used') {
          setErrors({ max_uses: messages.adminCoupon.errors.maxUsesBelowUsed })
          return
        }
      }
      setFormError(
        error instanceof ApiError && error.message
          ? error.message
          : messages.adminCoupon.errors.saveFailed,
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      className="rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] p-4 sm:p-5"
    >
      <h2 className="text-base font-semibold">
        {coupon ? messages.adminCoupon.editTitle(coupon.code) : messages.adminCoupon.createTitle}
      </h2>

      {formError && (
        <p
          role="alert"
          className="mt-3 rounded-sm border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {formError}
        </p>
      )}

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="coupon-code" className="block text-sm font-medium">
            {messages.adminCoupon.fields.code}
          </label>
          <input
            id="coupon-code"
            type="text"
            value={values.code}
            disabled={mode === 'edit'}
            onChange={(event) => setValues((current) => ({ ...current, code: event.target.value }))}
            className={inputClass}
            placeholder="SALE10"
          />
          {mode === 'edit' && (
            <p className="mt-1 text-xs text-[color:var(--admin-color-muted)]">
              {messages.adminCoupon.codeReadonlyNote}
            </p>
          )}
          {errors.code && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {errors.code}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="coupon-type" className="block text-sm font-medium">
            {messages.adminCoupon.fields.type}
          </label>
          <select
            id="coupon-type"
            value={values.type}
            onChange={(event) =>
              setValues((current) => ({ ...current, type: event.target.value as CouponType }))
            }
            className={inputClass}
          >
            <option value="percent">{messages.adminCoupon.typeLabels.percent}</option>
            <option value="fixed">{messages.adminCoupon.typeLabels.fixed}</option>
          </select>
        </div>

        <div>
          <label htmlFor="coupon-value" className="block text-sm font-medium">
            {messages.adminCoupon.fields.value}
          </label>
          <input
            id="coupon-value"
            type="text"
            inputMode="numeric"
            value={values.value}
            onChange={(event) =>
              setValues((current) => ({ ...current, value: event.target.value }))
            }
            className={inputClass}
            placeholder={values.type === 'percent' ? '10' : '200000'}
          />
          {errors.value && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {errors.value}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="coupon-min-order" className="block text-sm font-medium">
            {messages.adminCoupon.fields.minOrder}
          </label>
          <input
            id="coupon-min-order"
            type="text"
            inputMode="numeric"
            value={values.min_order}
            onChange={(event) =>
              setValues((current) => ({ ...current, min_order: event.target.value }))
            }
            className={inputClass}
          />
          {errors.min_order && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {errors.min_order}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="coupon-max-uses" className="block text-sm font-medium">
            {messages.adminCoupon.fields.maxUses}
          </label>
          <input
            id="coupon-max-uses"
            type="text"
            inputMode="numeric"
            value={values.max_uses}
            onChange={(event) =>
              setValues((current) => ({ ...current, max_uses: event.target.value }))
            }
            className={inputClass}
            placeholder={messages.adminCoupon.fields.maxUsesHint}
          />
          {errors.max_uses && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {errors.max_uses}
            </p>
          )}
        </div>

        <div className="flex items-end pb-2">
          <label className="inline-flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={values.is_active}
              onChange={(event) =>
                setValues((current) => ({ ...current, is_active: event.target.checked }))
              }
              className="size-4"
            />
            {messages.adminCoupon.fields.isActive}
          </label>
        </div>

        <div>
          <label htmlFor="coupon-starts-at" className="block text-sm font-medium">
            {messages.adminCoupon.fields.startsAt}
          </label>
          <input
            id="coupon-starts-at"
            type="datetime-local"
            value={values.starts_at}
            onChange={(event) =>
              setValues((current) => ({ ...current, starts_at: event.target.value }))
            }
            className={inputClass}
          />
          {errors.starts_at && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {errors.starts_at}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="coupon-expires-at" className="block text-sm font-medium">
            {messages.adminCoupon.fields.expiresAt}
          </label>
          <input
            id="coupon-expires-at"
            type="datetime-local"
            value={values.expires_at}
            onChange={(event) =>
              setValues((current) => ({ ...current, expires_at: event.target.value }))
            }
            className={inputClass}
          />
          {errors.expires_at && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {errors.expires_at}
            </p>
          )}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={isSubmitting}
          className="min-h-10 rounded-sm bg-[var(--admin-color-brand)] px-4 text-sm font-semibold text-[color:var(--admin-color-text)] hover:bg-[var(--admin-color-accent)] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)] disabled:opacity-60"
        >
          {isSubmitting ? messages.adminCoupon.saving : messages.adminCoupon.save}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="min-h-10 rounded-sm border border-[color:var(--admin-color-border)] px-4 text-sm font-medium hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)] disabled:opacity-60"
        >
          {messages.adminCoupon.cancel}
        </button>
      </div>
    </form>
  )
}

