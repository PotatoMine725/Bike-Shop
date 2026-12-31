import {
  defaultCouponFormValues,
  toDateTimeLocalInput,
  validateCouponForm,
} from './couponValidation'

test('validates and normalizes a valid percent coupon for creation', () => {
  const result = validateCouponForm(
    {
      ...defaultCouponFormValues,
      code: '  bike_10  ',
      type: 'percent',
      value: '15',
      min_order: '1000000',
      max_uses: '50',
      starts_at: '2026-12-31T08:00',
      expires_at: '2027-01-31T23:59',
      is_active: true,
    },
    'create',
  )

  expect(result.success).toBe(true)
  if (!result.success) return
  expect(result.data.code).toBe('BIKE_10')
  expect(result.data.value).toBe(15)
  expect(result.data.min_order).toBe(1_000_000)
  expect(result.data.max_uses).toBe(50)
  expect(result.data.starts_at).toMatch(/Z$/)
  expect(result.data.expires_at).toMatch(/Z$/)
})

test('rejects invalid code, percent over 100, non-positive value, and inverted dates', () => {
  const result = validateCouponForm(
    {
      ...defaultCouponFormValues,
      code: 'ab',
      type: 'percent',
      value: '120',
      min_order: '-10',
      max_uses: '0',
      starts_at: '2027-02-01T10:00',
      expires_at: '2027-01-01T10:00',
    },
    'create',
  )

  expect(result.success).toBe(false)
  if (result.success) return
  expect(result.errors.code).toBeTruthy()
  expect(result.errors.value).toBeTruthy()
  expect(result.errors.min_order).toBeTruthy()
  expect(result.errors.max_uses).toBeTruthy()
  expect(result.errors.expires_at).toBeTruthy()
})

test('allows unlimited max_uses and empty dates, and converts ISO to datetime-local', () => {
  const result = validateCouponForm(
    {
      ...defaultCouponFormValues,
      code: 'FIXED500K',
      type: 'fixed',
      value: '500000',
      min_order: '',
      max_uses: '',
      starts_at: '',
      expires_at: '',
    },
    'create',
  )

  expect(result.success).toBe(true)
  if (!result.success) return
  expect(result.data.min_order).toBe(0)
  expect(result.data.max_uses).toBeNull()
  expect(result.data.starts_at).toBeNull()
  expect(result.data.expires_at).toBeNull()
  expect(toDateTimeLocalInput(null)).toBe('')
  expect(toDateTimeLocalInput('2026-12-31T01:00:00Z')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
})

