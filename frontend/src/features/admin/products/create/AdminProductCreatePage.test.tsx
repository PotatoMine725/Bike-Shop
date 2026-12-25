import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { AdminProductCreatePage } from './AdminProductCreatePage'
import { useCreateAdminProduct } from './useCreateAdminProduct'

vi.mock('./useCreateAdminProduct', () => ({
  useCreateAdminProduct: vi.fn(),
}))

function mockHookState(overrides: Partial<ReturnType<typeof useCreateAdminProduct>>) {
  vi.mocked(useCreateAdminProduct).mockReturnValue({
    source: 'demo',
    categories: [],
    brands: [],
    isLoadingOptions: false,
    isOptionsError: false,
    isFetchingOptions: false,
    refetchOptions: vi.fn().mockResolvedValue(undefined),
    mutateAsync: vi.fn(),
    ...overrides,
  } as unknown as ReturnType<typeof useCreateAdminProduct>)
}

afterEach(() => vi.resetAllMocks())

test('waits for catalog options before rendering the creation form', () => {
  mockHookState({ isLoadingOptions: true })
  render(
    <MemoryRouter>
      <AdminProductCreatePage />
    </MemoryRouter>,
  )
  expect(screen.getByRole('status')).toHaveTextContent('Đang tải danh mục và thương hiệu…')
  expect(screen.queryByRole('button', { name: 'Lưu sản phẩm' })).not.toBeInTheDocument()
})

test('shows an error alert with a retry button when catalog options fail to load', async () => {
  const user = userEvent.setup()
  const refetchOptions = vi.fn().mockResolvedValue(undefined)
  mockHookState({ isOptionsError: true, refetchOptions })
  render(
    <MemoryRouter>
      <AdminProductCreatePage />
    </MemoryRouter>,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('Không thể tải danh mục và thương hiệu.')
  expect(screen.queryByRole('button', { name: 'Lưu sản phẩm' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  expect(refetchOptions).toHaveBeenCalledOnce()
})
