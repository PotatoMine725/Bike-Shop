import { aggregateTopProducts, selectLowStockVariants } from './productStats'

test('sums eligible sales across variants by product ID, sorts ties and returns the top five', () => {
  const lines = [
    { product_id: 'road', product_name: 'Xe đạp Road', quantity: 3 },
    { product_id: 'road', product_name: 'Xe đạp Road', quantity: 8 },
    { product_id: 'mtb-b', product_name: 'Xe đạp MTB', quantity: 9 },
    { product_id: 'mtb-a', product_name: 'Xe đạp MTB', quantity: 9 },
    { product_id: 'helmet', product_name: 'Mũ bảo hiểm', quantity: 9 },
    { product_id: 'lamp', product_name: 'Đèn xe', quantity: 8 },
    { product_id: 'bell', product_name: 'Chuông xe', quantity: 1 },
  ]

  expect(aggregateTopProducts(lines)).toEqual([
    { product_id: 'road', product_name: 'Xe đạp Road', quantity_sold: 11 },
    { product_id: 'helmet', product_name: 'Mũ bảo hiểm', quantity_sold: 9 },
    { product_id: 'mtb-a', product_name: 'Xe đạp MTB', quantity_sold: 9 },
    { product_id: 'mtb-b', product_name: 'Xe đạp MTB', quantity_sold: 9 },
    { product_id: 'lamp', product_name: 'Đèn xe', quantity_sold: 8 },
  ])
  expect(lines[0].quantity).toBe(3)
})

test('returns all ranked products when fewer than five exist, including no sales', () => {
  expect(aggregateTopProducts([])).toEqual([])
  expect(aggregateTopProducts([{ product_id: 'a', product_name: 'Đèn xe', quantity: 1 }])).toEqual([
    { product_id: 'a', product_name: 'Đèn xe', quantity_sold: 1 },
  ])
})

test('includes only out-of-stock and low-stock variants and sorts by stock then SKU', () => {
  const variants = [
    { sku: 'E', product_name: 'Xe đạp', variant_label: 'L', stock: 6 },
    { sku: 'D', product_name: 'Xe đạp', variant_label: 'M', stock: 5 },
    { sku: 'C', product_name: 'Xe đạp', variant_label: 'S', stock: 1 },
    { sku: 'B', product_name: 'Mũ bảo hiểm', variant_label: 'Đỏ', stock: 0 },
    { sku: 'A', product_name: 'Mũ bảo hiểm', variant_label: 'Đen', stock: 0 },
  ]

  expect(selectLowStockVariants(variants).map((variant) => variant.sku)).toEqual([
    'A',
    'B',
    'C',
    'D',
  ])
  expect(variants.map((variant) => variant.sku)).toEqual(['E', 'D', 'C', 'B', 'A'])
  expect(selectLowStockVariants([])).toEqual([])
  expect(selectLowStockVariants([variants[0]])).toEqual([])
})
