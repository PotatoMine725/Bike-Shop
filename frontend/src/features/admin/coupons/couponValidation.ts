import { messages } from '@/lib/messages'

import type { AdminCoupon, CouponCreatePayload, CouponType } from './types'

export interface CouponFormValues {
  code: string
  type: CouponType
  value: string
  min_order: string
  max_uses: string
  is_active: boolean
  starts_at: string
  expires_at: string
}

export type CouponFormErrors = Partial<Record<keyof CouponFormValues, string>>

export const defaultCouponFormValues: CouponFormValues = {
  code: '',
  type: 'percent',
  value: '',
  min_order: '0',
  max_uses: '',
  is_active: true,
  starts_at: '',
  expires_at: '',
}

const MAX_AMOUNT = 1_000_000_000_000
const MAX_USES = 1_000_000
const CODE_PATTERN = /^[A-Z0-9_-]{3,32}$/

function parseInteger(raw: string, min: number, max: number): number | undefined {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return undefined
  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return undefined
  return parsed
}

function parseDateTimeLocal(raw: string): string | null | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const date = new Date(trimmed)
  if (Number.isNaN(date.getTime())) return undefined
  return date.toISOString()
}

export function toDateTimeLocalInput(iso: string | null): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function couponToFormValues(coupon: AdminCoupon): CouponFormValues {
  return {
    code: coupon.code,
    type: coupon.type,
    value: String(coupon.value),
    min_order: String(coupon.min_order),
    max_uses: coupon.max_uses == null ? '' : String(coupon.max_uses),
    is_active: coupon.is_active,
    starts_at: toDateTimeLocalInput(coupon.starts_at),
    expires_at: toDateTimeLocalInput(coupon.expires_at),
  }
}

type ValidationResult =
  | { success: true; data: CouponCreatePayload }
  | { success: false; errors: CouponFormErrors }

export function validateCouponForm(
  values: CouponFormValues,
  mode: 'create' | 'edit',
): ValidationResult {
  const errors: CouponFormErrors = {}
  const normalizedCode = values.code.trim().toUpperCase()

  if (mode === 'create' && !CODE_PATTERN.test(normalizedCode)) {
    errors.code = messages.adminCoupon.validation.codeInvalid
  }

  const maxVal = values.type === 'percent' ? 100 : MAX_AMOUNT
  const value = parseInteger(values.value, 1, maxVal)
  if (value === undefined) {
    errors.value =
      values.type === 'percent'
        ? messages.adminCoupon.validation.percentInvalid
        : messages.adminCoupon.validation.valueInvalid
  }

  const minOrder =
    values.min_order.trim() === '' ? 0 : parseInteger(values.min_order, 0, MAX_AMOUNT)
  if (minOrder === undefined) {
    errors.min_order = messages.adminCoupon.validation.minOrderInvalid
  }

  const maxUses =
    values.max_uses.trim() === '' ? null : parseInteger(values.max_uses, 1, MAX_USES)
  if (maxUses === undefined) {
    errors.max_uses = messages.adminCoupon.validation.maxUsesInvalid
  }

  const startsAt = parseDateTimeLocal(values.starts_at)
  if (startsAt === undefined) {
    errors.starts_at = messages.adminCoupon.validation.dateInvalid
  }

  const expiresAt = parseDateTimeLocal(values.expires_at)
  if (expiresAt === undefined) {
    errors.expires_at = messages.adminCoupon.validation.dateInvalid
  } else if (startsAt && expiresAt && new Date(expiresAt) <= new Date(startsAt)) {
    errors.expires_at = messages.adminCoupon.validation.dateRangeInvalid
  }

  if (
    Object.keys(errors).length > 0 ||
    value === undefined ||
    minOrder === undefined ||
    maxUses === undefined ||
    startsAt === undefined ||
    expiresAt === undefined
  ) {
    return { success: false, errors }
  }

  return {
    success: true,
    data: {
      code: normalizedCode,
      type: values.type,
      value,
      min_order: minOrder,
      max_uses: maxUses,
      is_active: values.is_active,
      starts_at: startsAt,
      expires_at: expiresAt,
    },
  }
}

