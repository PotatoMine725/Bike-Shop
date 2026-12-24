import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { ApiError, apiClient } from '@/api/client'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import {
  isValidRecoveryEmail,
  requestPasswordReset,
  submitPasswordReset,
  validateResetPasswordInput,
} from '@/features/auth/passwordRecoveryApi'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'

function createTestClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
}

function renderRecovery(initialUrl: string) {
  return render(
    <QueryClientProvider client={createTestClient()}>
      <MemoryRouter initialEntries={[initialUrl]}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/login" element={<h1>Đăng nhập</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test('passwordRecoveryApi defaults to real apiClient, supports mock mode, and validates inputs', async () => {
  const postSpy = vi
    .spyOn(apiClient, 'post')
    .mockResolvedValueOnce({ data: { message: 'Sent' } })
    .mockResolvedValueOnce({ data: { message: 'Reset' } })

  await requestPasswordReset('an.nguyen@example.com')
  expect(postSpy).toHaveBeenCalledWith('/auth/forgot-password', {
    email: 'an.nguyen@example.com',
  })

  await submitPasswordReset({
    token: 'tok-123',
    new_password: 'NewPassword1!',
    confirm_password: 'NewPassword1!',
  })
  expect(postSpy).toHaveBeenCalledWith('/auth/reset-password', {
    token: 'tok-123',
    new_password: 'NewPassword1!',
    confirm_password: 'NewPassword1!',
  })

  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  await requestPasswordReset('demo@example.com')
  expect(postSpy).toHaveBeenCalledTimes(2)

  expect(isValidRecoveryEmail('an.nguyen@example.com')).toBe(true)
  expect(isValidRecoveryEmail('not-an-email')).toBe(false)
  expect(validateResetPasswordInput('weak', 'weak')).toBe('weak_password')
  expect(validateResetPasswordInput('StrongPass1!', 'OtherPass1!')).toBe('mismatch')
  expect(validateResetPasswordInput('StrongPass1!', 'StrongPass1!')).toBeNull()
})

test('submits forgot-password email and shows anti-enumeration confirmation', async () => {
  const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({ data: { message: 'ok' } })
  const user = userEvent.setup()

  renderRecovery('/forgot-password')

  await user.type(screen.getByLabelText('Địa chỉ email'), 'an.nguyen@example.com')
  await user.click(screen.getByRole('button', { name: 'Gửi liên kết đặt lại mật khẩu' }))

  expect(postSpy).toHaveBeenCalledWith('/auth/forgot-password', {
    email: 'an.nguyen@example.com',
  })
  expect(await screen.findByText('Kiểm tra hộp thư của bạn')).toBeInTheDocument()
  expect(screen.getByText(/an\.nguyen@example\.com/)).toBeInTheDocument()
})

test('rejects invalid email client-side and handles 429 rate-limit error on /forgot-password', async () => {
  const postSpy = vi
    .spyOn(apiClient, 'post')
    .mockRejectedValueOnce(new ApiError('Too many requests', 429, 'rate_limited'))
  const user = userEvent.setup()

  renderRecovery('/forgot-password')

  await user.type(screen.getByLabelText('Địa chỉ email'), 'sai-dinh-dang')
  await user.click(screen.getByRole('button', { name: 'Gửi liên kết đặt lại mật khẩu' }))
  expect(await screen.findByText('Vui lòng nhập địa chỉ email hợp lệ.')).toBeInTheDocument()
  expect(postSpy).not.toHaveBeenCalled()

  await user.clear(screen.getByLabelText('Địa chỉ email'))
  await user.type(screen.getByLabelText('Địa chỉ email'), 'an.nguyen@example.com')
  await user.click(screen.getByRole('button', { name: 'Gửi liên kết đặt lại mật khẩu' }))

  expect(
    await screen.findByText('Bạn vừa gửi yêu cầu quá nhiều lần. Vui lòng thử lại sau ít phút.'),
  ).toBeInTheDocument()
})

test('shows missing-token guidance on /reset-password when token param is absent', () => {
  renderRecovery('/reset-password')

  expect(
    screen.getByText('Liên kết đặt lại mật khẩu không hợp lệ hoặc thiếu mã xác thực.'),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Yêu cầu liên kết mới' })).toHaveAttribute(
    'href',
    '/forgot-password',
  )
})

test('submits valid reset-password form and handles expired token 400 error', async () => {
  const postSpy = vi
    .spyOn(apiClient, 'post')
    .mockRejectedValueOnce(new ApiError('Token expired', 400, 'invalid_token'))
    .mockResolvedValueOnce({ data: { message: 'Password reset' } })
  const user = userEvent.setup()

  renderRecovery('/reset-password?token=demo-token-123')

  await user.type(screen.getByLabelText('Mật khẩu mới'), 'StrongPass1!')
  await user.type(screen.getByLabelText('Xác nhận mật khẩu mới'), 'StrongPass1!')
  await user.click(screen.getByRole('button', { name: 'Lưu mật khẩu mới' }))

  expect(
    await screen.findByText('Liên kết đặt lại mật khẩu đã hết hạn hoặc đã được sử dụng.'),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Yêu cầu liên kết mới' })).toHaveAttribute(
    'href',
    '/forgot-password',
  )

  await user.click(screen.getByRole('button', { name: 'Lưu mật khẩu mới' }))
  expect(postSpy).toHaveBeenLastCalledWith('/auth/reset-password', {
    token: 'demo-token-123',
    new_password: 'StrongPass1!',
    confirm_password: 'StrongPass1!',
  })
  expect(await screen.findByText('Đặt lại mật khẩu thành công')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Đăng nhập ngay' })).toHaveAttribute('href', '/login')
})
