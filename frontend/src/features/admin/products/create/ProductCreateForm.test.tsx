import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ProductCreateForm } from './ProductCreateForm'
import { DuplicateProductSlugError, type ProductCreateOptions } from './productCreate'

const options: ProductCreateOptions = {
  categories: [
    { id: 'road', name: 'Đường trường', type: 'bike' },
    { id: 'mtb', name: 'Địa hình', type: 'bike' },
    { id: 'helmet', name: 'Mũ bảo hiểm', type: 'accessory' },
  ],
  brands: [
    { id: 'aero', name: 'Aero' },
    { id: 'urban', name: 'Urban' },
  ],
}

function renderForm(
  onCreate = vi
    .fn<React.ComponentProps<typeof ProductCreateForm>['onCreate']>()
    .mockResolvedValue(undefined),
) {
  const onCancel = vi.fn()
  render(<ProductCreateForm {...options} onCreate={onCreate} onCancel={onCancel} />)
  return { onCreate, onCancel }
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Tên sản phẩm'), 'Xe đạp Đường trường')
  await user.selectOptions(screen.getByLabelText('Danh mục'), 'road')
  await user.selectOptions(screen.getByLabelText('Thương hiệu'), 'aero')
}

test('generates a slug, keeps manual edits, and starts inactive', async () => {
  const user = userEvent.setup()
  renderForm()
  await user.type(screen.getByLabelText('Tên sản phẩm'), 'Xe đạp Đường trường')
  expect(screen.getByLabelText('Slug')).toHaveValue('xe-dap-duong-truong')
  expect(screen.getByLabelText('Trạng thái')).toHaveValue('inactive')
  await user.clear(screen.getByLabelText('Slug'))
  await user.type(screen.getByLabelText('Slug'), 'road-custom')
  await user.type(screen.getByLabelText('Tên sản phẩm'), ' R2')
  expect(screen.getByLabelText('Slug')).toHaveValue('road-custom')
})

test('shows connected field errors, focuses the first invalid field and does not submit', async () => {
  const user = userEvent.setup()
  const { onCreate } = renderForm()
  await user.click(screen.getByRole('button', { name: 'Lưu sản phẩm' }))
  const name = screen.getByLabelText('Tên sản phẩm')
  expect(name).toHaveFocus()
  expect(name).toHaveAttribute('aria-invalid', 'true')
  expect(name).toHaveAccessibleDescription('Nhập tên sản phẩm.')
  expect(screen.getByLabelText('Danh mục')).toHaveAccessibleDescription('Chọn danh mục phù hợp.')
  expect(onCreate).not.toHaveBeenCalled()
})

test('filters available categories by type and clears an incompatible selection', async () => {
  const user = userEvent.setup()
  renderForm()
  await user.selectOptions(screen.getByLabelText('Danh mục'), 'road')
  await user.selectOptions(screen.getByLabelText('Loại sản phẩm'), 'accessory')
  const category = screen.getByLabelText('Danh mục')
  expect(category).toHaveValue('')
  expect(within(category).queryByRole('option', { name: 'Đường trường' })).not.toBeInTheDocument()
  expect(within(category).getByRole('option', { name: 'Mũ bảo hiểm' })).toBeInTheDocument()
})

test('submits valid values once and locks controls while saving', async () => {
  const user = userEvent.setup()
  let finish!: () => void
  const create = vi
    .fn<React.ComponentProps<typeof ProductCreateForm>['onCreate']>()
    .mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )
  const { onCancel } = renderForm(create)
  await fillValidForm(user)
  await user.type(screen.getByLabelText('Mô tả'), 'Thông tin mẫu')
  await user.click(screen.getByRole('button', { name: 'Lưu sản phẩm' }))
  expect(create).toHaveBeenCalledExactlyOnceWith({
    name: 'Xe đạp Đường trường',
    slug: 'xe-dap-duong-truong',
    type: 'bike',
    category_id: 'road',
    brand_id: 'aero',
    description: 'Thông tin mẫu',
    is_active: false,
    specs: {},
  })
  expect(screen.getByRole('button', { name: 'Đang lưu…' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Hủy' })).toBeDisabled()
  expect(screen.getByLabelText('Tên sản phẩm')).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Đang lưu…' }))
  expect(create).toHaveBeenCalledTimes(1)
  expect(onCancel).not.toHaveBeenCalled()
  finish()
  expect(await screen.findByRole('button', { name: 'Lưu sản phẩm' })).toBeEnabled()
})

test('shows a duplicate slug error and permits retry with edited input', async () => {
  const user = userEvent.setup()
  const create = vi
    .fn<React.ComponentProps<typeof ProductCreateForm>['onCreate']>()
    .mockRejectedValueOnce(new DuplicateProductSlugError())
    .mockResolvedValueOnce(undefined)
  renderForm(create)
  await fillValidForm(user)
  await user.click(screen.getByRole('button', { name: 'Lưu sản phẩm' }))
  expect(await screen.findByText('Slug này đã được sử dụng.')).toBeInTheDocument()
  expect(screen.getByLabelText('Slug')).toHaveFocus()
  expect(screen.getByLabelText('Tên sản phẩm')).toHaveValue('Xe đạp Đường trường')
  await user.clear(screen.getByLabelText('Slug'))
  await user.type(screen.getByLabelText('Slug'), 'road-new')
  await user.click(screen.getByRole('button', { name: 'Lưu sản phẩm' }))
  expect(create).toHaveBeenCalledTimes(2)
  expect(create).toHaveBeenLastCalledWith(expect.objectContaining({ slug: 'road-new' }))
})

test('retains entered fields on a general save error and allows cancellation', async () => {
  const user = userEvent.setup()
  const create = vi
    .fn<React.ComponentProps<typeof ProductCreateForm>['onCreate']>()
    .mockRejectedValueOnce(new Error('Unavailable'))
  const { onCancel } = renderForm(create)
  await fillValidForm(user)
  await user.click(screen.getByRole('button', { name: 'Lưu sản phẩm' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Không thể lưu sản phẩm. Vui lòng thử lại.',
  )
  expect(screen.getByLabelText('Tên sản phẩm')).toHaveValue('Xe đạp Đường trường')
  expect(screen.getByLabelText('Danh mục')).toHaveValue('road')
  await user.click(screen.getByRole('button', { name: 'Hủy' }))
  expect(onCancel).toHaveBeenCalledOnce()
})

test('resumes slug auto-generation after clearing a manual slug', async () => {
  const user = userEvent.setup()
  renderForm()
  await user.type(screen.getByLabelText('Tên sản phẩm'), 'Xe đạp')
  expect(screen.getByLabelText('Slug')).toHaveValue('xe-dap')
  await user.clear(screen.getByLabelText('Slug'))
  await user.type(screen.getByLabelText('Slug'), 'slug-thu-cong')
  await user.clear(screen.getByLabelText('Slug'))
  await user.type(screen.getByLabelText('Tên sản phẩm'), ' mới')
  expect(screen.getByLabelText('Slug')).toHaveValue('xe-dap-moi')
})

test('preserves initialValues slug when editing the product name', async () => {
  const user = userEvent.setup()
  render(
    <ProductCreateForm
      initialValues={{
        name: 'Aero R2',
        slug: 'aero-r2',
        type: 'bike',
        category_id: 'road',
        brand_id: 'aero',
        description: 'Mô tả sẵn',
        is_active: true,
      }}
      categories={[
        { id: 'road', name: 'Đường trường', type: 'bike' },
        { id: 'helmet', name: 'Mũ bảo hiểm', type: 'accessory' },
      ]}
      brands={[{ id: 'aero', name: 'Aero' }]}
      onCreate={vi.fn()}
      onCancel={vi.fn()}
    />,
  )
  await user.type(screen.getByLabelText('Tên sản phẩm'), ' Pro')
  expect(screen.getByLabelText('Slug')).toHaveValue('aero-r2')
})
