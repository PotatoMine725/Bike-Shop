import { describe, expect, it } from 'vitest'

import { formatProductImageUrl } from '@/lib/productImage'

describe('formatProductImageUrl', () => {
  it('injects Cloudinary c_pad + b_auto transform for standard Cloudinary upload URLs', () => {
    const raw =
      'https://res.cloudinary.com/dtcxoncos/image/upload/v1798516472/bikeshop/cyclova/29-1.jpg'
    expect(formatProductImageUrl(raw)).toBe(
      'https://res.cloudinary.com/dtcxoncos/image/upload/c_pad,ar_4:3,b_auto,w_640,f_auto,q_auto/v1798516472/bikeshop/cyclova/29-1.jpg',
    )
    expect(formatProductImageUrl(raw, { aspectRatio: '16:10', width: 960 })).toBe(
      'https://res.cloudinary.com/dtcxoncos/image/upload/c_pad,ar_16:10,b_auto,w_960,f_auto,q_auto/v1798516472/bikeshop/cyclova/29-1.jpg',
    )
  })

  it('leaves non-Cloudinary, relative, empty, or already-transformed URLs untouched', () => {
    expect(formatProductImageUrl(null)).toBe('')
    expect(formatProductImageUrl('/placeholder/products/1.jpg')).toBe('/placeholder/products/1.jpg')
    expect(formatProductImageUrl('https://images.unsplash.com/photo-123')).toBe(
      'https://images.unsplash.com/photo-123',
    )
    const already =
      'https://res.cloudinary.com/dtcxoncos/image/upload/w_400,q_auto/v1/bikeshop/a.jpg'
    expect(formatProductImageUrl(already)).toBe(already)
  })
})
