import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import * as usersApi from './api'
import { AdminUserList } from './AdminUserList'
import { getMockAdminUsers, updateMockAdminUser } from './mock'
import type { AdminUserResult } from './types'

vi.mock('./mock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./mock')>()
  return {
    ...actual,
    getMockAdminUsers: vi.fn(actual.getMockAdminUsers),
    updateMockAdminUser: vi.fn(actual.updateMockAdminUser),
  }
})
beforeEach(async () => {
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const actual = await vi.importActual<typeof import('./mock')>('./mock')
  vi.mocked(getMockAdminUsers).mockReset().mockImplementation(actual.getMockAdminUsers)
  vi.mocked(updateMockAdminUser).mockReset().mockImplementation(actual.updateMockAdminUser)
})
afterEach(() => vi.unstubAllEnvs())

function renderList() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <AdminUserList />
    </QueryClientProvider>,
  )
}

test('shows users, roles, account status, protected current admin and pagination', async () => {
  renderList()
  expect(screen.getByRole('heading', { name: 'Người dùng' })).toBeInTheDocument()
  const table = await screen.findByRole('table')
  expect(within(table).getAllByRole('row')).toHaveLength(11)
  for (const name of ['Người dùng', 'Email', 'Quyền', 'Trạng thái', 'Thao tác'])
    expect(within(table).getByRole('columnheader', { name })).toBeInTheDocument()
  const current = within(table).getByRole('row', { name: /admin-demo/ })
  expect(within(current).getByText('Bạn')).toBeInTheDocument()
  expect(within(current).getByText('Quản trị viên')).toBeInTheDocument()
  expect(within(current).queryByRole('button')).not.toBeInTheDocument()
  expect(screen.getByText('Dữ liệu demo')).toBeInTheDocument()
  expect(screen.getByText('Hiển thị 1–10 / 15 người dùng')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Bảng danh sách người dùng' })).toHaveAttribute(
    'tabindex',
    '0',
  )
})

test('combines search and filters, changes pages and resets', async () => {
  const user = userEvent.setup()
  renderList()
  await screen.findByText('Hiển thị 1–10 / 15 người dùng')
  await user.click(screen.getByRole('button', { name: 'Trang sau' }))
  expect(await screen.findByText('Hiển thị 11–15 / 15 người dùng')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
  const last = screen.getByRole('row', { name: /customer13/ })
  expect(within(last).getByText('Chưa có email')).toBeInTheDocument()
  await user.click(screen.getByLabelText('Tìm kiếm'))
  await user.paste('khach mau 02')
  await user.selectOptions(screen.getByLabelText('Quyền'), 'customer')
  await user.selectOptions(screen.getByLabelText('Trạng thái'), 'inactive')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByText('Hiển thị 1–1 / 1 người dùng')).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /customer02/ })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Đặt lại' }))
  expect(await screen.findByText('Hiển thị 1–10 / 15 người dùng')).toBeInTheDocument()
})

test('confirms lock and unlock, restores focus on cancellation, and refreshes the row', async () => {
  const user = userEvent.setup()
  renderList()
  await screen.findByRole('table')
  const trigger = screen.getByRole('button', { name: 'Khóa customer01' })
  await user.click(trigger)
  const dialog = screen.getByRole('alertdialog', { name: 'Khóa tài khoản' })
  expect(within(dialog).getByText(/customer01/)).toBeInTheDocument()
  expect(within(dialog).getByRole('button', { name: 'Hủy' })).toHaveFocus()
  await user.keyboard('{Escape}')
  expect(trigger).toHaveFocus()
  expect(updateMockAdminUser).not.toHaveBeenCalled()
  await user.click(trigger)
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận' }),
  )
  const unlock = await screen.findByRole('button', { name: 'Mở khóa customer01' })
  expect(screen.getByText('Đã khóa tài khoản customer01.')).toBeInTheDocument()
  await user.click(unlock)
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận' }),
  )
  expect(await screen.findByRole('button', { name: 'Khóa customer01' })).toBeInTheDocument()
  expect(updateMockAdminUser).toHaveBeenCalledTimes(2)
})

test('confirms the new role, preserves data after an error and permits retry', async () => {
  const user = userEvent.setup()
  vi.mocked(updateMockAdminUser).mockRejectedValueOnce(new Error('Unavailable'))
  renderList()
  await screen.findByRole('table')
  await user.click(screen.getByRole('button', { name: 'Đổi quyền customer02' }))
  const dialog = screen.getByRole('alertdialog', { name: 'Đổi quyền tài khoản' })
  expect(within(dialog).getByText(/customer02.*Quản trị viên/)).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }))
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Không thể cập nhật tài khoản. Vui lòng thử lại.',
  )
  expect(
    within(screen.getByRole('row', { name: /customer02/ })).getByText('Khách hàng'),
  ).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }))
  expect(await screen.findByText('Đã cập nhật quyền của customer02.')).toBeInTheDocument()
  expect(
    within(screen.getByRole('row', { name: /customer02/ })).getByText('Quản trị viên'),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Đổi quyền customer02' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận' }),
  )
  expect(
    await within(screen.getByRole('row', { name: /customer02/ })).findByText('Khách hàng'),
  ).toBeInTheDocument()
})

test('locks confirmation controls during a pending mutation', async () => {
  const actual = await vi.importActual<typeof import('./mock')>('./mock')
  let finish!: () => Promise<void>
  vi.mocked(updateMockAdminUser).mockImplementationOnce(
    (id, patch) =>
      new Promise((resolve) => {
        finish = async () => resolve(await actual.updateMockAdminUser(id, patch))
      }),
  )
  const user = userEvent.setup()
  renderList()
  await screen.findByRole('table')
  await user.click(screen.getByRole('button', { name: 'Khóa customer03' }))
  const dialog = screen.getByRole('alertdialog')
  await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }))
  expect(within(dialog).getByRole('button', { name: 'Đang xử lý…' })).toBeDisabled()
  expect(within(dialog).getByRole('button', { name: 'Hủy' })).toBeDisabled()
  await user.click(within(dialog).getByRole('button', { name: 'Đang xử lý…' }))
  expect(updateMockAdminUser).toHaveBeenCalledTimes(1)
  await act(async () => finish())
  expect(await screen.findByRole('button', { name: 'Mở khóa customer03' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Mở khóa customer03' }))
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận' }),
  )
  expect(await screen.findByRole('button', { name: 'Khóa customer03' })).toBeInTheDocument()
})

test('shows loading, retries errors, and handles empty results', async () => {
  const user = userEvent.setup()
  let reject!: (error: Error) => void
  vi.mocked(getMockAdminUsers).mockReturnValueOnce(
    new Promise<AdminUserResult>((_, fail) => {
      reject = fail
    }),
  )
  renderList()
  expect(screen.getByText('Đang tải người dùng…')).toBeInTheDocument()
  reject(new Error('Unavailable'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Không thể tải danh sách người dùng.')
  await user.click(screen.getByRole('button', { name: 'Thử lại' }))
  await screen.findByRole('table')
  await user.click(screen.getByLabelText('Tìm kiếm'))
  await user.paste('not-found')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  expect(await screen.findByText('Không tìm thấy người dùng phù hợp.')).toBeInTheDocument()
  expect(screen.getByText('0 người dùng')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled()
})

test('queries real API when VITE_USE_MOCK_API is not true', async () => {
  vi.stubEnv('VITE_USE_MOCK_API', '')
  const listSpy = vi.spyOn(usersApi, 'listAdminUsers').mockResolvedValueOnce({
    items: [
      {
        id: 'u-1',
        username: 'an',
        first_name: 'An',
        last_name: 'Nguyen',
        email: 'an@example.com',
        role: 'customer',
        is_active: true,
      },
    ],
    total: 1,
    page: 1,
    size: 10,
  })
  renderList()
  const table = await screen.findByRole('table')
  expect(within(table).getByText('Nguyen An')).toBeInTheDocument()
  expect(listSpy).toHaveBeenCalledTimes(1)
  expect(getMockAdminUsers).not.toHaveBeenCalled()
})

test('returns to the previous valid page after locking the final filtered users', async () => {
  const user = userEvent.setup()
  renderList()
  await screen.findByRole('table')
  await user.selectOptions(screen.getByLabelText('Trạng thái'), 'active')
  await user.click(screen.getByRole('button', { name: 'Áp dụng' }))
  await screen.findByText('Hiển thị 1–10 / 12 người dùng')
  await user.click(screen.getByRole('button', { name: 'Trang sau' }))
  await screen.findByText('Hiển thị 11–12 / 12 người dùng')
  await user.click(
    within(screen.getByRole('table')).getAllByRole('button', { name: /^Khóa customer/ })[0],
  )
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận' }),
  )
  await screen.findByText('Hiển thị 11–11 / 11 người dùng')
  await user.click(
    within(screen.getByRole('table')).getByRole('button', { name: /^Khóa customer/ }),
  )
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận' }),
  )
  expect(await screen.findByText('Hiển thị 1–10 / 10 người dùng')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled()
}, 15000)

test('isolates confirmation from the background and restores previous inert state and focus', async () => {
  const user = userEvent.setup()
  const { container } = renderList()
  const trigger = await screen.findByRole('button', { name: 'Khóa customer01' })
  const alreadyInert = document.createElement('div')
  alreadyInert.setAttribute('inert', '')
  document.body.append(alreadyInert)
  try {
    await user.click(trigger)
    const dialog = screen.getByRole('alertdialog')
    expect(container).toHaveAttribute('inert')
    expect(dialog.closest('[inert]')).toBeNull()
    await user.tab()
    expect(within(dialog).getByRole('button', { name: 'Xác nhận' })).toHaveFocus()
    await user.tab({ shift: true })
    expect(within(dialog).getByRole('button', { name: 'Hủy' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(container).not.toHaveAttribute('inert')
    expect(alreadyInert).toHaveAttribute('inert')
    expect(trigger).toHaveFocus()
    expect(updateMockAdminUser).not.toHaveBeenCalled()
  } finally {
    alreadyInert.remove()
  }
})

test('releases the background when the user page unmounts with a dialog open', async () => {
  const user = userEvent.setup()
  const { container, unmount } = renderList()
  await user.click(await screen.findByRole('button', { name: 'Đổi quyền customer02' }))
  expect(container).toHaveAttribute('inert')
  unmount()
  expect(container).not.toHaveAttribute('inert')
})
