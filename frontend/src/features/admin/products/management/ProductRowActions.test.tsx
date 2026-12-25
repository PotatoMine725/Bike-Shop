import { useState } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { ProductRowActions } from './ProductRowActions'

const product = { id: 'road', name: 'Xe đạp Road', is_active: true }

function renderActions(
  onToggle = vi.fn().mockResolvedValue(undefined),
  onDelete = vi.fn().mockResolvedValue(undefined),
) {
  render(
    <MemoryRouter>
      <ProductRowActions
        product={product}
        editHref="/admin/products/road/edit"
        onToggle={onToggle}
        onDelete={onDelete}
      />
    </MemoryRouter>,
  )
  return { onToggle, onDelete }
}

test('links to edit and requests the opposite selling status', async () => {
  const user = userEvent.setup()
  const { onToggle } = renderActions()
  expect(screen.getByRole('link', { name: 'Sửa Xe đạp Road' })).toHaveAttribute(
    'href',
    '/admin/products/road/edit',
  )
  await user.click(screen.getByRole('button', { name: 'Ngừng bán Xe đạp Road' }))
  expect(onToggle).toHaveBeenCalledExactlyOnceWith('road', false)
  expect(await screen.findByText('Đã cập nhật trạng thái sản phẩm.')).toBeInTheDocument()
})

test('confirms deletion, restores focus on cancel and supports Escape', async () => {
  const user = userEvent.setup()
  const { onDelete } = renderActions()
  const trigger = screen.getByRole('button', { name: 'Xóa Xe đạp Road' })
  await user.click(trigger)
  const dialog = screen.getByRole('alertdialog', { name: 'Xóa sản phẩm' })
  expect(within(dialog).getByText(/Xe đạp Road/)).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Hủy' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  expect(trigger).toHaveFocus()
  expect(onDelete).not.toHaveBeenCalled()
  await user.click(trigger)
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xóa' }))
  expect(onDelete).toHaveBeenCalledExactlyOnceWith('road')
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
})

test('keeps the confirmation open on deletion failure and allows a retry', async () => {
  const user = userEvent.setup()
  const onDelete = vi
    .fn()
    .mockRejectedValueOnce(new Error('Conflict'))
    .mockResolvedValueOnce(undefined)
  renderActions(vi.fn(), onDelete)
  await user.click(screen.getByRole('button', { name: 'Xóa Xe đạp Road' }))
  const dialog = screen.getByRole('alertdialog')
  await user.click(within(dialog).getByRole('button', { name: 'Xóa' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Không thể xóa sản phẩm. Vui lòng thử lại.',
  )
  expect(within(dialog).getByRole('button', { name: 'Hủy' })).toBeEnabled()
  await user.click(within(dialog).getByRole('button', { name: 'Xóa' }))
  expect(onDelete).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
})

test('moves focus to main when the triggering row is removed after deletion', async () => {
  const user = userEvent.setup()
  function RowHost() {
    const [exists, setExists] = useState(true)
    return (
      <main tabIndex={-1}>
        {exists && (
          <ProductRowActions
            product={product}
            editHref="/admin/products/road/edit"
            onToggle={vi.fn().mockResolvedValue(undefined)}
            onDelete={async () => {
              setExists(false)
            }}
          />
        )}
      </main>
    )
  }
  render(
    <MemoryRouter>
      <RowHost />
    </MemoryRouter>,
  )
  await user.click(screen.getByRole('button', { name: 'Xóa Xe đạp Road' }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xóa' }))
  expect(screen.getByRole('main')).toHaveFocus()
})
