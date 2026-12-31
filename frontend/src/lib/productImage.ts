const CLOUDINARY_UPLOAD_SEGMENT = '/image/upload/'

export interface ProductImageTransformOptions {
  aspectRatio?: '4:3' | '16:10' | '1:1'
  width?: number
}

/**
 * Adds Cloudinary `c_pad` + `b_auto` transforms so portrait, square, and landscape
 * product photos all match the card aspect ratio without cropping or mismatched bars.
 * Non-Cloudinary URLs (or URLs that already contain transforms) are returned unchanged.
 */
export function formatProductImageUrl(
  url: string | null | undefined,
  options: ProductImageTransformOptions = {},
): string {
  if (!url) return ''
  const aspectRatio = options.aspectRatio ?? '4:3'
  const width = options.width ?? 640

  try {
    const parsed = new URL(url)
    if (parsed.hostname !== 'res.cloudinary.com') return url
    const markerIndex = parsed.pathname.indexOf(CLOUDINARY_UPLOAD_SEGMENT)
    if (markerIndex === -1) return url

    const afterUpload = parsed.pathname.slice(markerIndex + CLOUDINARY_UPLOAD_SEGMENT.length)
    // Skip if transforms are already present before version/public_id
    if (/^(?:[a-z]+_[^/]+,)*[a-z]+_[^/]+\//.test(afterUpload)) {
      return url
    }

    const transform = `c_pad,ar_${aspectRatio},b_auto,w_${width},f_auto,q_auto`
    parsed.pathname = `${parsed.pathname.slice(0, markerIndex + CLOUDINARY_UPLOAD_SEGMENT.length)}${transform}/${afterUpload}`
    return parsed.toString()
  } catch {
    return url
  }
}
