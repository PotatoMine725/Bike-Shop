import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage'
import { messages } from '@/lib/messages'

function renderVerify(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/login" element={<h1>Đăng nhập</h1>} />
        <Route path="/register" element={<h1>Đăng ký</h1>} />
        <Route path="/" element={<h1>Trang chủ</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('VerifyEmailPage', () => {
  it('shows missing-token error without calling API when token query param is absent', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    renderVerify('/verify-email')

    expect(screen.getByRole('alert')).toHaveTextContent(messages.verifyEmailMissingToken)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('submits token once on confirmation, shows loading then success state', async () => {
    let resolveFetch!: (res: Response) => void
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()

    renderVerify('/verify-email?token=abc-verify-token')

    const confirmBtn = screen.getByRole('button', { name: messages.verifyEmailSubmit })
    await user.click(confirmBtn)

    expect(screen.getByRole('button', { name: messages.verifyEmailSubmitting })).toBeDisabled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/verify-email',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ token: 'abc-verify-token' }),
      }),
    )

    resolveFetch(
      new Response(JSON.stringify({ message: 'Email verified successfully' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    expect(await screen.findByText(messages.verifyEmailSuccessTitle)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(messages.verifyEmailSuccessBody)
    expect(screen.getByRole('link', { name: messages.verifyEmailGoLogin })).toHaveAttribute(
      'href',
      '/login',
    )
  })

  it.each([
    ['invalid_token', 400, messages.verifyEmailInvalidToken],
    ['token_used', 400, messages.verifyEmailTokenUsed],
    ['token_expired', 400, messages.verifyEmailTokenExpired],
    ['email_taken', 409, messages.emailTaken],
  ])('maps backend error %s (%i) to Vietnamese alert', async (code, status, expectedText) => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code, message: 'Server message' }), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()

    renderVerify('/verify-email?token=bad-token')
    await user.click(screen.getByRole('button', { name: messages.verifyEmailSubmit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(expectedText)
    expect(screen.queryByRole('button', { name: messages.retry })).not.toBeInTheDocument()
  })

  it('offers a retry button on transient network error and succeeds on retry', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Email verified successfully' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()

    renderVerify('/verify-email?token=retry-token')
    await user.click(screen.getByRole('button', { name: messages.verifyEmailSubmit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(messages.verifyEmailFailure)
    const retryBtn = screen.getByRole('button', { name: messages.retry })
    await user.click(retryBtn)

    expect(await screen.findByText(messages.verifyEmailSuccessTitle)).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
