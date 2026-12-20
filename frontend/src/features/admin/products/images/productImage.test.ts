import {
  createLocalProductImage,
  detachVariantImages,
  moveProductImage,
  removeLocalProductImage,
  validateImageFile,
  type ProductImage,
} from './productImage'

const images: ProductImage[] = [
  { id: 'a', product_id: 'p', variant_id: 'v', url: 'blob:a', file_name: 'a.png', sort_order: 0 },
  { id: 'b', product_id: 'p', variant_id: null, url: 'blob:b', file_name: 'b.jpg', sort_order: 1 },
  {
    id: 'c',
    product_id: 'p',
    variant_id: 'other',
    url: 'blob:c',
    file_name: 'c.webp',
    sort_order: 2,
  },
]

afterEach(() => vi.unstubAllGlobals())

test('accepts JPEG, PNG and WebP files within 5 MB and rejects invalid files', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp'])
    expect(validateImageFile(new File(['data'], 'image', { type }))).toBeNull()
  expect(validateImageFile(new File(['file'], 'bad.txt', { type: 'text/plain' }))).toBe(
    'Chỉ hỗ trợ ảnh JPEG, PNG và WebP.',
  )
  expect(
    validateImageFile(
      new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' }),
    ),
  ).toBe('Ảnh phải có dung lượng từ 1 byte đến 5 MB.')
  expect(validateImageFile(new File([], 'empty.png', { type: 'image/png' }))).toBe(
    'Ảnh phải có dung lượng từ 1 byte đến 5 MB.',
  )
})

test('creates a local object URL and releases it when removing the image', () => {
  const create = vi.fn().mockReturnValue('blob:new')
  const revoke = vi.fn()
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }),
  )
  const file = new File(['data'], 'bike.png', { type: 'image/png' })
  const result = createLocalProductImage(file, 'p', 'v', 3)
  expect(result).toMatchObject({
    product_id: 'p',
    variant_id: 'v',
    url: 'blob:new',
    file_name: 'bike.png',
    sort_order: 3,
  })
  expect(create).toHaveBeenCalledExactlyOnceWith(file)
  expect(
    removeLocalProductImage([...images, result], result.id).map((image) => image.sort_order),
  ).toEqual([0, 1, 2])
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:new')
})

test('moves images and keeps consecutive sort orders, preserving the input and variant attachments', () => {
  const moved = moveProductImage(images, 'b', 'up')
  expect(moved.map((image) => [image.id, image.sort_order])).toEqual([
    ['b', 0],
    ['a', 1],
    ['c', 2],
  ])
  expect(moveProductImage(images, 'a', 'up')).toEqual(images)
  expect(moveProductImage(images, 'c', 'down')).toEqual(images)
  expect(images.map((image) => image.id)).toEqual(['a', 'b', 'c'])
  expect(detachVariantImages(images, 'v').map((image) => image.variant_id)).toEqual([
    null,
    null,
    'other',
  ])
})
