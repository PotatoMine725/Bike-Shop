import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { ApiError, apiClient } from '@/api/client'
import { AccountPage } from '@/features/account/AccountPage'
import {
  changeAccountPassword,
  fetchAccountProfile,
  validateChangePasswordInput,
  type AccountProfile,
} from '@/features/account/accountApi'
import { useAuthStore } from '@/stores/authStore'

function createTestClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
}

function renderAccountPage() {
  return render(
    <QueryClientProvider client={createTestClient()}>
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<AccountPage />} />
          <Route path="/account/orders" element={<h1>Đơn hàng của tôi</h1>} />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const sampleProfile: AccountProfile = {
  id: 'usr-001',
  username: 'an.nguyen',
  first_name: 'An',
  last_name: 'Nguyễn Văn',
  dob: '1998-05-14',
}

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  useAuthStore.setState({ accessToken: 'test-token', user: null })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test('accountApi defaults to real apiClient, supports mock mode, and validates password rules', async () => {
  const getSpy = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: sampleProfile })
  const postSpy = vi
    .spyOn(apiClient, 'post')
    .mockResolvedValueOnce({ data: { message: 'Password changed successfully' } })

  expect(await fetchAccountProfile()).toEqual(sampleProfile)
  expect(getSpy).toHaveBeenCalledWith('/auth/me', { signal: undefined })

  await changeAccountPassword({
    current_password: 'OldPassword1!',
    new_password: 'NewPassword2@',
    confirm_password: 'NewPassword2@',
  })
  expect(postSpy).toHaveBeenCalledWith('/auth/change-password', {
    current_password: 'OldPassword1!',
    new_password: 'NewPassword2@',
    confirm_password: 'NewPassword2@',
  })

  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const mockProfile = await fetchAccountProfile()
  expect(mockProfile.username).toBeTruthy()
  expect(getSpy).toHaveBeenCalledTimes(1)

  expect(
    validateChangePasswordInput({
      current_password: 'OldPassword1!',
      new_password: 'weak',
      confirm_password: 'weak',
    }),
  ).toBe('weak_password')
  expect(
    validateChangePasswordInput({
      current_password: 'OldPassword1!',
      new_password: 'StrongPass1!',
      confirm_password: 'StrongPass2!',
    }),
  ).toBe('mismatch')
  expect(
    validateChangePasswordInput({
      current_password: 'OldPassword1!',
      new_password: 'StrongPass1!',
      confirm_password: 'StrongPass1!',
    }),
  ).toBeNull()
})

test('renders profile info, links to orders, and submits valid password change', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: sampleProfile })
  const postSpy = vi
    .spyOn(apiClient, 'post')
    .mockResolvedValueOnce({ data: { message: 'Password changed successfully' } })

  const user = userEvent.setup()
  renderAccountPage()

  expect(await screen.findByText('Nguyễn Văn An')).toBeInTheDocument()
  expect(screen.getByText('an.nguyen')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Xem đơn hàng của tôi' })).toHaveAttribute(
    'href',
    '/account/orders',
  )

  await user.type(screen.getByLabelText('Mật khẩu hiện tại'), 'OldPass1!')
  await user.type(screen.getByLabelText('Mật khẩu mới'), 'NewPass2@')
  await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'NewPass2@')
  await user.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }))

  expect(postSpy).toHaveBeenCalledWith('/auth/change-password', {
    current_password: 'OldPass1!',
    new_password: 'NewPass2@',
    confirm_password: 'NewPass2@',
  })
  expect(await screen.findByText('Đổi mật khẩu thành công.')).toBeInTheDocument()
})

test('rejects weak or mismatched password client-side without calling API', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: sampleProfile })
  const postSpy = vi.spyOn(apiClient, 'post')

  const user = userEvent.setup()
  renderAccountPage()

  await screen.findByText('Nguyễn Văn An')

  await user.type(screen.getByLabelText('Mật khẩu hiện tại'), 'OldPass1!')
  await user.type(screen.getByLabelText('Mật khẩu mới'), 'simple123')
  await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'simple123')
  await user.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }))

  expect(
    await screen.findByText(
      'Mật khẩu mới cần 8–72 ký tự, gồm chữ hoa, chữ thường, chữ số và ký tự đặc biệt.',
    ),
  ).toBeInTheDocument()
  expect(postSpy).not.toHaveBeenCalled()
})

test('shows server error on 400 password change failure', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: sampleProfile })
  vi.spyOn(apiClient, 'post').mockRejectedValueOnce(
    new ApiError('Current password is incorrect', 400, 'invalid_password'),
  )

  const user = userEvent.setup()
  renderAccountPage()

  await screen.findByText('Nguyễn Văn An')

  await user.type(screen.getByLabelText('Mật khẩu hiện tại'), 'WrongPass1!')
  await user.type(screen.getByLabelText('Mật khẩu mới'), 'NewPass2@')
  await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'NewPass2@')
  await user.click(screen.getByRole('button', { name: 'Cập nhật mật khẩu' }))

  expect(
    await screen.findByText('Mật khẩu hiện tại không đúng hoặc mật khẩu mới không hợp lệ.'),
  ).toBeInTheDocument()
})

test('logs out cleanly and clears both auth session and stored chat session', async () => {
  window.localStorage.setItem('bikeshop.chat.session', 'chat-session-prev-user')
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: sampleProfile })
  const postSpy = vi
    .spyOn(apiClient, 'post')
    .mockResolvedValueOnce({ data: { message: 'Logout successfully' } })

  const user = userEvent.setup()
  renderAccountPage()

  await screen.findByText('Nguyễn Văn An')
  await user.click(screen.getByRole('button', { name: 'Đăng xuất' }))

  expect(postSpy).toHaveBeenCalledWith('/auth/logout')
  expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument()
  expect(useAuthStore.getState().accessToken).toBeNull()
  expect(window.localStorage.getItem('bikeshop.chat.session')).toBeNull()
})

test('prompts login on 401 unauthorized response', async () => {
  vi.spyOn(apiClient, 'get').mockRejectedValueOnce(
    new ApiError('Unauthorized', 401, 'unauthorized'),
  )

  renderAccountPage()

  expect(
    await screen.findByText('Vui lòng đăng nhập để xem và quản lý tài khoản của bạn.'),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Đăng nhập' })).toHaveAttribute('href', '/login')
})

test('clears cached account profile on logout so a subsequent user never sees previous user data', async () => {
  const sharedClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 30_000 },
      mutations: { retry: false },
    },
  })
  const secondProfile: AccountProfile = {
    id: 'usr-002',
    username: 'binh.tran',
    first_name: 'Bình',
    last_name: 'Trần Thị',
    dob: '1999-11-20',
  }

  const getSpy = vi
    .spyOn(apiClient, 'get')
    .mockResolvedValueOnce({ data: sampleProfile })
    .mockResolvedValueOnce({ data: secondProfile })
  vi.spyOn(apiClient, 'post').mockResolvedValueOnce({ data: { message: 'Logout successfully' } })

  const user = userEvent.setup()
  useAuthStore.setState({ accessToken: 'token-user-a', user: null })

  const firstRender = render(
    <QueryClientProvider client={sharedClient}>
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<AccountPage />} />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

  expect(await screen.findByText('Nguyễn Văn An')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Đăng xuất' }))
  expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument()
  firstRender.unmount()

  useAuthStore.setState({ accessToken: 'token-user-b', user: null })

  render(
    <QueryClientProvider client={sharedClient}>
      <MemoryRouter initialEntries={['/account']}>
        <Routes>
          <Route path="/account" element={<AccountPage />} />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

  expect(await screen.findByText('Trần Thị Bình')).toBeInTheDocument()
  expect(screen.getByText('binh.tran')).toBeInTheDocument()
  expect(screen.queryByText('Nguyễn Văn An')).not.toBeInTheDocument()
  expect(getSpy).toHaveBeenCalledTimes(2)
})
