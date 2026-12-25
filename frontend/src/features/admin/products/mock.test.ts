import { DuplicateProductSlugError } from './create/productCreate'
import {
  createMockAdminProduct,
  getMockAdminProducts,
  queryAdminProducts,
  resetMockAdminProducts,
} from './mock'
import { defaultProductQuery, type AdminProduct, type AdminProductQuery } from './types'

afterEach(() => resetMockAdminProducts())

const products: AdminProduct[] = [
  {
    id: 'road',
    name: 'Xe đạp Đường trường',
    slug: 'road-r2',
    type: 'bike',
    category_id: 'road',
    category_name: 'Road',
    brand_name: 'Aero',
    min_price: 9_900_000,
    stock: 3,
    is_active: true,
  },
  {
    id: 'mtb',
    name: 'Xe đạp Địa hình',
    slug: 'trail-m1',
    type: 'bike',
    category_id: 'mtb',
    category_name: 'MTB',
    brand_name: 'Trail',
    min_price: 7_690_000,
    stock: 0,
    is_active: false,
  },
  {
    id: 'helmet',
    name: 'Mũ bảo hiểm',
    slug: 'helmet-urban',
    type: 'accessory',
    category_id: 'helmet',
    category_name: 'Mũ bảo hiểm',
    brand_name: 'Urban',
    min_price: 450_000,
    stock: 12,
    is_active: true,
  },
]

test('finds product names and slugs case-insensitively, with or without Vietnamese accents', () => {
  expect(
    queryAdminProducts(products, {
      ...defaultProductQuery,
      q: '  XE DAP DUONG TRUONG  ',
    }).items.map((p) => p.id),
  ).toEqual(['road'])
  expect(
    queryAdminProducts(products, { ...defaultProductQuery, q: 'TRAIL-M1' }).items.map((p) => p.id),
  ).toEqual(['mtb'])
  expect(
    queryAdminProducts(products, { ...defaultProductQuery, q: 'Mũ bảo hiểm' }).items.map(
      (p) => p.id,
    ),
  ).toEqual(['helmet'])
  expect(queryAdminProducts(products, { ...defaultProductQuery, q: '  ' }).total).toBe(3)
})

test('combines search, type, category and status filters before pagination', () => {
  const query: AdminProductQuery = {
    ...defaultProductQuery,
    q: 'xe dap',
    type: 'bike',
    category_id: 'mtb',
    status: 'inactive',
  }
  expect(queryAdminProducts(products, query)).toEqual({
    items: [products[1]],
    total: 1,
    page: 1,
    size: 10,
  })
  expect(queryAdminProducts(products, { ...query, status: 'active' }).items).toEqual([])
  expect(queryAdminProducts(products, { ...query, type: 'accessory' }).total).toBe(0)
})

test('sorts by name then ID, paginates without changing the input and reports total matches', () => {
  const rows = Array.from({ length: 13 }, (_, i) => ({
    ...products[0],
    id: String(i + 1).padStart(2, '0'),
    name: 'Xe đạp',
  })).reverse()
  const first = queryAdminProducts(rows, defaultProductQuery)
  const second = queryAdminProducts(rows, { ...defaultProductQuery, page: 2 })
  expect(first.items.map((p) => p.id)).toEqual([
    '01',
    '02',
    '03',
    '04',
    '05',
    '06',
    '07',
    '08',
    '09',
    '10',
  ])
  expect(second.items.map((p) => p.id)).toEqual(['11', '12', '13'])
  expect(second.total).toBe(13)
  expect(second.page).toBe(2)
  expect(rows[0].id).toBe('13')
  const empty = queryAdminProducts(rows, { ...defaultProductQuery, q: 'missing' })
  expect(empty).toEqual({ items: [], total: 0, page: 1, size: 10 })
})

test('the demo catalog has more than one page and includes active and inactive products', async () => {
  const first = await getMockAdminProducts(defaultProductQuery)
  const second = await getMockAdminProducts({ ...defaultProductQuery, page: 2 })
  expect(first.items).toHaveLength(10)
  expect(first.total).toBeGreaterThan(10)
  expect(second.items.length).toBeGreaterThan(0)
  expect(second.items.every((p) => !first.items.some((item) => item.id === p.id))).toBe(true)
  expect(
    (await getMockAdminProducts({ ...defaultProductQuery, status: 'inactive' })).total,
  ).toBeGreaterThan(0)
})

test('creates a mock product with zero price and stock, rejects duplicate slugs, and resets cleanly', async () => {
  const initialTotal = (await getMockAdminProducts(defaultProductQuery)).total
  const created = await createMockAdminProduct({
    name: 'Xe đạp mới',
    slug: 'xe-dap-moi',
    type: 'bike',
    category_id: 'road',
    brand_id: 'aero',
    description: 'Mô tả mẫu',
    is_active: false,
    specs: {},
  })

  expect(created.name).toBe('Xe đạp mới')
  expect(created.slug).toBe('xe-dap-moi')
  expect(created.description).toBe('Mô tả mẫu')
  expect(created.category_name).toBe('Đường trường')
  expect(created.brand_name).toBe('Aero')
  expect(created.min_price).toBe(0)
  expect(created.stock).toBe(0)
  expect(created.is_active).toBe(false)
  const listed = await getMockAdminProducts({ ...defaultProductQuery, q: 'xe-dap-moi' })
  expect(listed.items[0]?.description).toBe('Mô tả mẫu')
  expect((await getMockAdminProducts(defaultProductQuery)).total).toBe(initialTotal + 1)

  await expect(
    createMockAdminProduct({
      name: 'Trùng slug',
      slug: 'xe-dap-moi',
      type: 'bike',
      category_id: 'road',
      brand_id: 'aero',
      description: '',
      is_active: false,
      specs: {},
    }),
  ).rejects.toBeInstanceOf(DuplicateProductSlugError)

  resetMockAdminProducts()
  expect((await getMockAdminProducts(defaultProductQuery)).total).toBe(initialTotal)
})
