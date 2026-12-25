import {
  createProductSlug,
  validateProductCreate,
  type ProductCreateValues,
  type ProductCreateOptions,
} from './productCreate'

const options: ProductCreateOptions = {
  categories: [
    { id: 'road', name: 'Đường trường', type: 'bike' },
    { id: 'helmet', name: 'Mũ bảo hiểm', type: 'accessory' },
  ],
  brands: [{ id: 'aero', name: 'Aero' }],
}
const valid: ProductCreateValues = {
  name: '  Xe đạp Đường trường  ',
  slug: 'xe-dap-duong-truong',
  type: 'bike',
  category_id: 'road',
  brand_id: 'aero',
  description: ' Mô tả mẫu ',
  is_active: false,
}

test('generates lowercase ASCII slugs from Vietnamese text and punctuation', () => {
  expect(createProductSlug('  Xe đạp Đường trường 2026 / R2! ')).toBe('xe-dap-duong-truong-2026-r2')
  expect(createProductSlug('--- Đ Ừ --')).toBe('d-u')
  expect(createProductSlug(' @!? ')).toBe('')
})

test('returns trimmed product data and empty specs for valid input', () => {
  expect(validateProductCreate(valid, options)).toEqual({
    success: true,
    data: { ...valid, name: 'Xe đạp Đường trường', description: 'Mô tả mẫu', specs: {} },
  })
})

test('rejects missing required fields, invalid slug and unknown catalog choices', () => {
  const invalid = validateProductCreate(
    { ...valid, name: '  ', slug: 'hello--World', category_id: 'missing', brand_id: '' },
    options,
  )
  expect(invalid).toMatchObject({
    success: false,
    errors: {
      name: expect.any(String),
      slug: expect.any(String),
      category_id: expect.any(String),
      brand_id: expect.any(String),
    },
  })
  expect(
    validateProductCreate(
      { ...valid, slug: '', type: '', category_id: 'helmet', brand_id: 'unknown' },
      options,
    ),
  ).toMatchObject({
    success: false,
    errors: {
      slug: expect.any(String),
      type: expect.any(String),
      category_id: expect.any(String),
      brand_id: expect.any(String),
    },
  })
})

test('rejects a category that does not match the selected product type', () => {
  expect(validateProductCreate({ ...valid, type: 'accessory' }, options)).toMatchObject({
    success: false,
    errors: { category_id: expect.any(String) },
  })
})

test('rejects names and slugs exceeding 200 characters while allowing 200 characters', () => {
  const maxName = 'a'.repeat(200)
  const maxSlug = 'b'.repeat(200)
  expect(validateProductCreate({ ...valid, name: maxName, slug: maxSlug }, options)).toMatchObject({
    success: true,
  })
  expect(
    validateProductCreate({ ...valid, name: 'a'.repeat(201), slug: 'b'.repeat(201) }, options),
  ).toMatchObject({
    success: false,
    errors: {
      name: expect.any(String),
      slug: expect.any(String),
    },
  })
})
