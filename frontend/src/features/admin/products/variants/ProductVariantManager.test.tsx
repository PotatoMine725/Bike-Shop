import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProductVariantManager } from './ProductVariantManager'
import { DuplicateVariantSkuError, type ProductVariant } from './variant'

const variants: ProductVariant[] = [
  {
    id: 'v1',
    product_id: 'road',
    sku: 'ROAD-M',
    attributes: { size: 'M', color: 'Đen' },
    price: 12000000,
    compare_at_price: 15000000,
    stock: 4,
    weight_g: 8000,
  },
]

function renderManager(
  onSave = vi.fn().mockResolvedValue(undefined),
  onDelete = vi.fn().mockResolvedValue(undefined),
) {
  render(<ProductVariantManager variants={variants} onSave={onSave} onDelete={onDelete} />)
  return { onSave, onDelete }
}

test('lists variants and adds a valid variant after inline validation', async () => {
  const user = userEvent.setup()
  const { onSave } = renderManager()
  const table = screen.getByRole('table')
  expect(within(table).getByText('ROAD-M')).toBeInTheDocument()
  expect(within(table).getByText('12.000.000đ')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Thêm biến thể' }))
  expect(screen.getByLabelText('SKU')).toHaveFocus()
  await user.click(screen.getByRole('button', { name: 'Lưu biến thể' }))
  expect(screen.getByLabelText('SKU')).toHaveAccessibleDescription('Nhập SKU.')
  expect(onSave).not.toHaveBeenCalled()
  await user.type(screen.getByLabelText('SKU'), 'ROAD-L')
  await user.type(screen.getByLabelText('Size'), 'L')
  await user.type(screen.getByLabelText('Màu'), 'Đỏ')
  await user.type(screen.getByLabelText('Giá bán (đ)'), '10000000')
  await user.type(screen.getByLabelText('Tồn kho'), '3')
  await user.click(screen.getByRole('button', { name: 'Lưu biến thể' }))
  expect(onSave).toHaveBeenCalledExactlyOnceWith(
    {
      sku: 'ROAD-L',
      attributes: { size: 'L', color: 'Đỏ' },
      price: 10000000,
      compare_at_price: null,
      stock: 3,
      weight_g: null,
    },
    undefined,
  )
  expect(await screen.findByText('Đã lưu biến thể.')).toBeInTheDocument()
})

test('prefills the edit form, keeps SKU conflict errors and permits retry', async () => {
  const user = userEvent.setup()
  const save = vi
    .fn()
    .mockRejectedValueOnce(new DuplicateVariantSkuError())
    .mockResolvedValueOnce(undefined)
  renderManager(save)
  await user.click(screen.getByRole('button', { name: 'Sửa ROAD-M' }))
  expect(screen.getByLabelText('SKU')).toHaveValue('ROAD-M')
  expect(screen.getByLabelText('Giá bán (đ)')).toHaveValue('12000000')
  await user.click(screen.getByRole('button', { name: 'Lưu biến thể' }))
  expect(await screen.findByText('SKU này đã được sử dụng.')).toBeInTheDocument()
  await user.clear(screen.getByLabelText('SKU'))
  await user.type(screen.getByLabelText('SKU'), 'ROAD-M-NEW')
  await user.click(screen.getByRole('button', { name: 'Lưu biến thể' }))
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ sku: 'ROAD-M-NEW' }), 'v1')
})

test('requires confirmation before deleting a variant', async () => {
  const user = userEvent.setup()
  const { onDelete } = renderManager()
  await user.click(screen.getByRole('button', { name: 'Xóa ROAD-M' }))
  const dialog = screen.getByRole('alertdialog', { name: 'Xóa biến thể' })
  await user.click(within(dialog).getByRole('button', { name: 'Hủy' }))
  expect(onDelete).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Xóa ROAD-M' }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xóa' }))
  expect(onDelete).toHaveBeenCalledExactlyOnceWith('v1')
  expect(await screen.findByText('Đã xóa biến thể.')).toBeInTheDocument()
})
