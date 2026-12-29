import { ApiError, apiClient } from '@/api/client'

import {
  createAdminProduct,
  createAdminVariant,
  deleteAdminProduct,
  deleteAdminVariant,
  getAdminProduct,
  listAdminBrands,
  listAdminCategories,
  listAdminProducts,
  replaceAdminProductImages,
  setAdminProductStatus,
  updateAdminProduct,
  updateAdminVariant,
  uploadAdminImage,
} from './api'
import { DuplicateProductSlugError } from './create/productCreate'
import { defaultProductQuery } from './types'
import { DuplicateVariantSkuError } from './variants/variant'

afterEach(() => vi.restoreAllMocks())

test('maps admin categories and brands with string IDs', async () => {
  vi.spyOn(apiClient, 'get')
    .mockResolvedValueOnce({
      data: [
        { id: 1, name: 'Đường trường', slug: 'road', parent_id: null, type: 'bike' },
        { id: 2, name: 'Chung', slug: 'general', parent_id: null, type: null },
      ],
    })
    .mockResolvedValueOnce({
      data: [{ id: 10, name: 'Aero', slug: 'aero', logo_url: null }],
    })

  expect(await listAdminCategories()).toEqual([
    { id: '1', name: 'Đường trường', type: 'bike' },
    { id: '2', name: 'Chung', type: 'bike' },
  ])
  expect(await listAdminBrands()).toEqual([{ id: '10', name: 'Aero' }])
})

test('lists admin products omitting empty filters and mapping status and pagination', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: {
      items: [
        {
          id: 5,
          name: 'Aero R2',
          slug: 'aero-r2',
          type: 'bike',
          category_id: 1,
          category_name: 'Đường trường',
          brand_id: 10,
          brand_name: 'Aero',
          min_price: 12_500_000,
          stock: 8,
          is_active: true,
        },
      ],
      page: 2,
      page_size: 10,
      total: 11,
    },
  })

  const result = await listAdminProducts({
    ...defaultProductQuery,
    q: '  aero  ',
    type: 'bike',
    category_id: '1',
    status: 'active',
    page: 2,
    size: 10,
  })

  expect(get).toHaveBeenCalledWith('/admin/products', {
    params: {
      q: 'aero',
      type: 'bike',
      category_id: 1,
      is_active: true,
      page: 2,
      page_size: 10,
    },
  })
  expect(result).toEqual({
    items: [
      {
        id: '5',
        name: 'Aero R2',
        slug: 'aero-r2',
        type: 'bike',
        category_id: '1',
        category_name: 'Đường trường',
        brand_name: 'Aero',
        min_price: 12_500_000,
        stock: 8,
        is_active: true,
      },
    ],
    page: 2,
    size: 10,
    total: 11,
  })
})

test('returns null on 404 when fetching product detail and omits specs when updating', async () => {
  vi.spyOn(apiClient, 'get').mockRejectedValueOnce(new ApiError('Not found', 404, 'product_not_found'))
  expect(await getAdminProduct('999')).toBeNull()

  const patch = vi.spyOn(apiClient, 'patch').mockResolvedValueOnce({
    data: {
      id: 5,
      name: 'Aero R2 Updated',
      slug: 'aero-r2',
      type: 'bike',
      category_id: 1,
      category_name: 'Đường trường',
      brand_id: 10,
      brand_name: 'Aero',
      description: 'Mô tả mới',
      min_price: 12_500_000,
      stock: 8,
      is_active: true,
      variants: [],
      images: [],
    },
  })

  await updateAdminProduct('5', {
    name: 'Aero R2 Updated',
    slug: 'aero-r2',
    type: 'bike',
    category_id: '1',
    brand_id: '10',
    description: 'Mô tả mới',
    is_active: true,
    specs: {},
  })

  const sentPayload = patch.mock.calls[0]?.[1] as Record<string, unknown>
  expect(patch).toHaveBeenCalledWith('/admin/products/5', expect.any(Object))
  expect(sentPayload).not.toHaveProperty('specs')
  expect(sentPayload.category_id).toBe(1)
  expect(sentPayload.brand_id).toBe(10)
})

test('maps 409 slug/SKU conflicts and sends expected_stock only when stock changes', async () => {
  vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
    new ApiError('Slug taken', 409, 'product_slug_taken'),
  )
  await expect(
    createAdminProduct({
      name: 'Bike',
      slug: 'aero-r2',
      type: 'bike',
      category_id: '1',
      brand_id: '10',
      description: '',
      is_active: false,
      specs: {},
    }),
  ).rejects.toBeInstanceOf(DuplicateProductSlugError)

  vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
    new ApiError('SKU taken', 409, 'variant_sku_taken'),
  )
  await expect(
    createAdminVariant('5', {
      sku: 'AERO-M',
      attributes: { size: 'M' },
      price: 10_000_000,
      compare_at_price: null,
      stock: 3,
      weight_g: null,
    }),
  ).rejects.toBeInstanceOf(DuplicateVariantSkuError)

  const patch = vi.spyOn(apiClient, 'patch').mockResolvedValue({
    data: {
      id: 7,
      product_id: 5,
      sku: 'AERO-M',
      attributes: { size: 'M' },
      price: 11_000_000,
      compare_at_price: null,
      stock: 5,
      weight_g: null,
    },
  })

  await updateAdminVariant(
    '7',
    {
      sku: 'AERO-M',
      attributes: { size: 'M' },
      price: 11_000_000,
      compare_at_price: null,
      stock: 3,
      weight_g: null,
    },
    3,
  )
  expect(patch.mock.calls[0]?.[1]).not.toHaveProperty('stock')
  expect(patch.mock.calls[0]?.[1]).not.toHaveProperty('expected_stock')

  await updateAdminVariant(
    '7',
    {
      sku: 'AERO-M',
      attributes: { size: 'M' },
      price: 11_000_000,
      compare_at_price: null,
      stock: 5,
      weight_g: null,
    },
    3,
  )
  expect(patch.mock.calls[1]?.[1]).toMatchObject({ stock: 5, expected_stock: 3 })
})

test('uploads image via multipart FormData and replaces product image list via PUT', async () => {
  const post = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
    data: { url: 'https://cdn.example/bike.png', width: 800, height: 600 },
  })
  const put = vi.spyOn(apiClient, 'put').mockResolvedValueOnce({
    data: {
      images: [
        { id: 21, url: 'https://cdn.example/bike.png', variant_id: 7, sort_order: 0 },
      ],
    },
  })
  const patch = vi.spyOn(apiClient, 'patch').mockResolvedValueOnce({ data: {} })
  const del = vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: undefined })

  const uploadedUrl = await uploadAdminImage(new File(['img'], 'bike.png', { type: 'image/png' }))
  expect(uploadedUrl).toBe('https://cdn.example/bike.png')
  expect(post).toHaveBeenCalledWith(
    '/admin/uploads',
    expect.any(FormData),
    expect.objectContaining({ headers: { 'Content-Type': 'multipart/form-data' } }),
  )

  await replaceAdminProductImages('5', [
    { id: '20', variant_id: null },
    { url: uploadedUrl, variant_id: '7' },
  ])
  expect(put).toHaveBeenCalledWith('/admin/products/5/images', {
    images: [
      { id: 20, variant_id: null },
      { url: 'https://cdn.example/bike.png', variant_id: 7 },
    ],
  })

  await setAdminProductStatus('5', true)
  expect(patch).toHaveBeenCalledWith('/admin/products/5', { is_active: true })
  await deleteAdminVariant('7')
  expect(del).toHaveBeenCalledWith('/admin/variants/7')
  await deleteAdminProduct('5')
  expect(del).toHaveBeenCalledWith('/admin/products/5')
})

