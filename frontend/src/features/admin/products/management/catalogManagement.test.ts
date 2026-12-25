import { DuplicateProductSlugError } from '../create/productCreate'
import {
  addMockProductImage,
  assignMockProductImage,
  createMockAdminProduct,
  deleteMockAdminProduct,
  deleteMockProductImage,
  deleteMockProductVariant,
  getMockAdminProduct,
  getMockAdminProducts,
  moveMockProductImage,
  resetMockAdminProducts,
  saveMockProductVariant,
  setMockProductStatus,
  updateMockAdminProduct,
} from '../mock'
import { defaultProductQuery } from '../types'
import { DuplicateVariantSkuError, type VariantData } from '../variants/variant'

const product = {
  name: 'Xe đạp quản lý test',
  slug: 'quan-ly-test',
  type: 'bike' as const,
  category_id: 'road',
  brand_id: 'aero',
  description: 'Mô tả',
  is_active: false,
  specs: {},
}

const variant: VariantData = {
  sku: 'MANAGEMENT-TEST',
  attributes: { size: 'M' },
  price: 2_000_000,
  compare_at_price: null,
  stock: 3,
  weight_g: null,
}

beforeEach(() => resetMockAdminProducts())

afterEach(() => {
  resetMockAdminProducts()
  vi.unstubAllGlobals()
})

test('updates a product, excludes its own slug from duplicate checking, toggles and removes it from the list', async () => {
  const created = await createMockAdminProduct(product)
  await updateMockAdminProduct(created.id, {
    ...product,
    name: 'Tên mới',
    description: 'Mô tả mới',
  })
  expect(await getMockAdminProduct(created.id)).toMatchObject({
    name: 'Tên mới',
    slug: product.slug,
    description: 'Mô tả mới',
  })
  await expect(
    updateMockAdminProduct(created.id, { ...product, slug: 'aero-r2' }),
  ).rejects.toBeInstanceOf(DuplicateProductSlugError)
  await setMockProductStatus(created.id, true)
  expect(
    (await getMockAdminProducts({ ...defaultProductQuery, q: product.slug, status: 'active' }))
      .items,
  ).toHaveLength(1)
  await deleteMockAdminProduct(created.id)
  expect(await getMockAdminProduct(created.id)).toBeNull()
  expect((await getMockAdminProducts({ ...defaultProductQuery, q: product.slug })).total).toBe(0)
})

test('maintains globally unique SKUs, derives inventory, and detaches variant images when deleting a variant', async () => {
  const created = await createMockAdminProduct({ ...product, slug: 'variant-management-test' })
  const other = await createMockAdminProduct({ ...product, slug: 'other-management-test' })
  const first = await saveMockProductVariant(created.id, variant)
  await expect(saveMockProductVariant(other.id, variant)).rejects.toBeInstanceOf(
    DuplicateVariantSkuError,
  )
  await expect(
    saveMockProductVariant(other.id, { ...variant, sku: 'INVALID-EDIT' }, first.id),
  ).rejects.toThrow()
  const second = await saveMockProductVariant(created.id, {
    ...variant,
    sku: 'MANAGEMENT-SECOND',
    price: 1_000_000,
    stock: 2,
  })
  expect(await getMockAdminProduct(created.id)).toMatchObject({ min_price: 1_000_000, stock: 5 })
  await saveMockProductVariant(created.id, { ...variant, stock: 0 }, first.id)
  expect(await getMockAdminProduct(created.id)).toMatchObject({ min_price: 1_000_000, stock: 2 })
  const create = vi.fn().mockReturnValue('blob:test')
  const revoke = vi.fn()
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }),
  )
  const image = await addMockProductImage(
    created.id,
    new File(['data'], 'test.png', { type: 'image/png' }),
    second.id,
  )
  await deleteMockProductVariant(created.id, second.id)
  expect(await getMockAdminProduct(created.id)).toMatchObject({
    min_price: 2_000_000,
    stock: 0,
    images: [{ id: image.id, variant_id: null }],
  })
  await deleteMockProductVariant(created.id, first.id)
  expect(await getMockAdminProduct(created.id)).toMatchObject({
    min_price: 0,
    stock: 0,
    variants: [],
  })
  await deleteMockAdminProduct(created.id)
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:test')
  await deleteMockAdminProduct(other.id)
})

test('persists image ordering and association and releases the object URL on removal', async () => {
  const created = await createMockAdminProduct({ ...product, slug: 'image-management-test' })
  const savedVariant = await saveMockProductVariant(created.id, { ...variant, sku: 'IMAGE-SKU' })
  const create = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second')
  const revoke = vi.fn()
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }),
  )
  const file = new File(['data'], 'image.png', { type: 'image/png' })
  await expect(addMockProductImage(created.id, file, 'missing')).rejects.toThrow()
  const first = await addMockProductImage(created.id, file, null)
  const second = await addMockProductImage(created.id, file, savedVariant.id)
  await moveMockProductImage(created.id, second.id, 'up')
  await assignMockProductImage(created.id, first.id, savedVariant.id)
  expect(
    (await getMockAdminProduct(created.id))?.images.map((img) => [
      img.id,
      img.sort_order,
      img.variant_id,
    ]),
  ).toEqual([
    [second.id, 0, savedVariant.id],
    [first.id, 1, savedVariant.id],
  ])
  await deleteMockProductImage(created.id, second.id)
  expect((await getMockAdminProduct(created.id))?.images).toMatchObject([
    { id: first.id, sort_order: 0 },
  ])
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:second')
  await deleteMockAdminProduct(created.id)
  expect(revoke).toHaveBeenLastCalledWith('blob:first')
})

