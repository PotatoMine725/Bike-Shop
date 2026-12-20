import {
  calculateProductInventory,
  validateVariant,
  type ProductVariant,
  type VariantFormValues,
} from './variant'

const valid: VariantFormValues = {
  sku: ' ROAD-M ',
  size: ' M ',
  color: ' Đen ',
  price: '12000000',
  compare_at_price: '15000000',
  stock: '4',
  weight_g: '8000',
}

test('validates and normalizes variant data with optional size, color, comparison price and weight', () => {
  expect(validateVariant(valid)).toEqual({
    success: true,
    data: {
      sku: 'ROAD-M',
      attributes: { size: 'M', color: 'Đen' },
      price: 12000000,
      compare_at_price: 15000000,
      stock: 4,
      weight_g: 8000,
    },
  })
  expect(
    validateVariant({
      ...valid,
      size: '',
      color: '',
      compare_at_price: '',
      weight_g: '',
      price: '0',
      stock: '0',
    }),
  ).toEqual({
    success: true,
    data: {
      sku: 'ROAD-M',
      attributes: {},
      price: 0,
      compare_at_price: null,
      stock: 0,
      weight_g: null,
    },
  })
})

test('rejects empty SKUs, unsafe/negative/fractional integers and comparison prices below the selling price', () => {
  expect(
    validateVariant({
      ...valid,
      sku: '  ',
      price: '-1',
      stock: '1.5',
      weight_g: '9007199254740992',
      compare_at_price: '2e4',
    }),
  ).toMatchObject({
    success: false,
    errors: {
      sku: expect.any(String),
      price: expect.any(String),
      stock: expect.any(String),
      weight_g: expect.any(String),
      compare_at_price: expect.any(String),
    },
  })
  expect(validateVariant({ ...valid, compare_at_price: '1' })).toMatchObject({
    success: false,
    errors: { compare_at_price: expect.any(String) },
  })
})

test('computes price and stock from all remaining variants, including zero and no variants', () => {
  const variants: ProductVariant[] = [
    {
      id: 'a',
      product_id: 'road',
      sku: 'A',
      attributes: {},
      price: 12000000,
      compare_at_price: null,
      stock: 0,
      weight_g: null,
    },
    {
      id: 'b',
      product_id: 'road',
      sku: 'B',
      attributes: {},
      price: 10000000,
      compare_at_price: null,
      stock: 5,
      weight_g: null,
    },
  ]
  expect(calculateProductInventory(variants)).toEqual({ min_price: 10000000, stock: 5 })
  expect(calculateProductInventory([variants[0]])).toEqual({ min_price: 12000000, stock: 0 })
  expect(calculateProductInventory([])).toEqual({ min_price: 0, stock: 0 })
})
