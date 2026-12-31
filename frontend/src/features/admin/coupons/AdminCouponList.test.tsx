import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ApiError, apiClient } from '@/api/client'

import { AdminCouponList } from './AdminCouponList'
import type { AdminCoupon } from './types'

const sampleCoupon: AdminCoupon = {
  id: 1,
  code: 'SALE10',
  type: 'percent',
  value: 10,
  min_order: 500_000,
  max_uses: 100,
  used_count: 5,
  is_active: true,
  starts_at: null,
  expires_at: null,
  created_at: '2026-12-30T00:00:00Z',
}

function renderList() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <AdminCouponList />
    </QueryClientProvider>,
  )
}

afterEach(() => vi.restoreAllMocks())

test('renders coupon list, searches by code, and creates a new coupon', async () => {
  const user = userEvent.setup()
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({
    data: { items: [sampleCoupon], page: 1, page_size: 20, total: 1 },
  })
  const post = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
    data: { ...sampleCoupon, id: 2, code: 'TET2027', value: 200_000, type: 'fixed' },
  })

  renderList()
  const table = await screen.findByRole('table')
  expect(within(table).getByRole('rowheader', { name: 'SALE10' })).toBeInTheDocument()
  expect(within(table).getByText('10%')).toBeInTheDocument()
  expect(within(table).getByText('500.000đ')).toBeInTheDocument()
  expect(within(table).getByText('5 / 100')).toBeInTheDocument()

  await user.type(screen.getByLabelText('Tìm mã giảm giá'), 'tet')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(get).toHaveBeenLastCalledWith('/admin/coupons', {
    params: { q: 'tet', page: 1, page_size: 20 },
  })

  await user.click(screen.getByRole('button', { name: 'Tạo mã giảm giá' }))
  await user.type(screen.getByLabelText('Mã giảm giá'), 'tet2027')
  await user.selectOptions(screen.getByLabelText('Loại giảm giá'), 'fixed')
  await user.type(screen.getByLabelText('Giá trị giảm'), '200000')
  await user.click(screen.getByRole('button', { name: 'Lưu mã giảm giá' }))

  expect(post).toHaveBeenCalledWith(
    '/admin/coupons',
    expect.objectContaining({ code: 'TET2027', type: 'fixed', value: 200_000 }),
  )
  expect(await screen.findByRole('status')).toHaveTextContent('Đã tạo mã giảm giá TET2027.')
})

test('handles 409 coupon_code_taken on create and 409 coupon_in_use on delete', async () => {
  const user = userEvent.setup()
  vi.spyOn(apiClient, 'get').mockResolvedValue({
    data: { items: [sampleCoupon], page: 1, page_size: 20, total: 1 },
  })
  vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
    new ApiError('Taken', 409, 'coupon_code_taken'),
  )
  vi.spyOn(apiClient, 'delete').mockRejectedValueOnce(
    new ApiError('In use', 409, 'coupon_in_use'),
  )

  renderList()
  await screen.findByRole('table')

  await user.click(screen.getByRole('button', { name: 'Tạo mã giảm giá' }))
  await user.type(screen.getByLabelText('Mã giảm giá'), 'SALE10')
  await user.type(screen.getByLabelText('Giá trị giảm'), '10')
  await user.click(screen.getByRole('button', { name: 'Lưu mã giảm giá' }))
  expect(await screen.findByText('Mã giảm giá này đã tồn tại.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Hủy' }))

  await user.click(screen.getByRole('button', { name: 'Xóa SALE10' }))
  await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xóa' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Mã giảm giá đã được sử dụng trong đơn hàng, hãy tắt thay vì xóa.',
  )
})

test('edits coupon without sending code and toggles active status', async () => {
  const user = userEvent.setup()
  vi.spyOn(apiClient, 'get').mockResolvedValue({
    data: { items: [sampleCoupon], page: 1, page_size: 20, total: 1 },
  })
  const patch = vi
    .spyOn(apiClient, 'patch')
    .mockResolvedValueOnce({ data: { ...sampleCoupon, value: 20 } })
    .mockResolvedValueOnce({ data: { ...sampleCoupon, is_active: false } })

  renderList()
  await screen.findByRole('table')

  await user.click(screen.getByRole('button', { name: 'Sửa SALE10' }))
  expect(screen.getByLabelText('Mã giảm giá')).toBeDisabled()
  await user.clear(screen.getByLabelText('Giá trị giảm'))
  await user.type(screen.getByLabelText('Giá trị giảm'), '20')
  await user.click(screen.getByRole('button', { name: 'Lưu mã giảm giá' }))

  expect(patch.mock.calls[0]?.[0]).toBe('/admin/coupons/1')
  expect(patch.mock.calls[0]?.[1]).not.toHaveProperty('code')
  expect(patch.mock.calls[0]?.[1]).toMatchObject({ value: 20 })

  await user.click(screen.getByRole('button', { name: 'Tắt SALE10' }))
  expect(patch).toHaveBeenLastCalledWith('/admin/coupons/1', { is_active: false })
})

