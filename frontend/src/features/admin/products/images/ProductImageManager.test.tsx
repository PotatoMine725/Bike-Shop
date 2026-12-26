import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ProductImageManager } from './ProductImageManager'
import type { ProductImage } from './productImage'

const images: ProductImage[] = [
  {
    id: 'a',
    product_id: 'p',
    variant_id: null,
    url: 'blob:a',
    file_name: 'front.png',
    sort_order: 0,
  },
  {
    id: 'b',
    product_id: 'p',
    variant_id: 'v',
    url: 'blob:b',
    file_name: 'side.png',
    sort_order: 1,
  },
]
const variants = [{ id: 'v', sku: 'ROAD-M' }]

function renderManager() {
  const callbacks = {
    onUpload: vi.fn().mockResolvedValue(undefined),
    onMove: vi.fn().mockResolvedValue(undefined),
    onRemove: vi.fn().mockResolvedValue(undefined),
    onAssign: vi.fn().mockResolvedValue(undefined),
  }
  render(<ProductImageManager images={images} variants={variants} {...callbacks} />)
  return callbacks
}

test('shows previews, uploads a valid file and can attach it to a variant', async () => {
  const user = userEvent.setup()
  const { onUpload } = renderManager()
  expect(screen.getByRole('img', { name: 'front.png' })).toHaveAttribute('src', 'blob:a')
  const file = new File(['data'], 'new.png', { type: 'image/png' })
  await user.upload(screen.getByLabelText('Chọn ảnh'), file)
  await user.selectOptions(screen.getByLabelText('Gắn ảnh mới với'), 'v')
  await user.click(screen.getByRole('button', { name: 'Thêm ảnh' }))
  expect(onUpload).toHaveBeenCalledExactlyOnceWith(file, 'v')
  expect(await screen.findByText('Đã thêm ảnh.')).toBeInTheDocument()
})

test('rejects an unsupported file without invoking the upload', async () => {
  const user = userEvent.setup({ applyAccept: false })
  const { onUpload } = renderManager()
  await user.upload(
    screen.getByLabelText('Chọn ảnh'),
    new File(['txt'], 'bad.txt', { type: 'text/plain' }),
  )
  await user.click(screen.getByRole('button', { name: 'Thêm ảnh' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Chỉ hỗ trợ ảnh JPEG, PNG và WebP.')
  expect(onUpload).not.toHaveBeenCalled()
})

test('moves, assigns, and confirms removal of images', async () => {
  const user = userEvent.setup()
  const { onMove, onAssign, onRemove } = renderManager()
  expect(screen.getByRole('button', { name: 'Di chuyển front.png lên' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Di chuyển side.png xuống' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Di chuyển side.png lên' }))
  expect(onMove).toHaveBeenCalledExactlyOnceWith('b', 'up')
  await user.selectOptions(screen.getByLabelText('Gắn front.png với'), 'v')
  expect(onAssign).toHaveBeenCalledExactlyOnceWith('a', 'v')
  await user.click(screen.getByRole('button', { name: 'Xóa front.png' }))
  const dialog = screen.getByRole('alertdialog', { name: 'Xóa ảnh' })
  await user.click(within(dialog).getByRole('button', { name: 'Hủy' }))
  expect(onRemove).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Xóa front.png' }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xóa' }))
  expect(onRemove).toHaveBeenCalledExactlyOnceWith('a')
})
