import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { messages } from '@/lib/messages'

import { AuthPage } from './AuthPage'
import { clearAccessToken, getAccessToken } from './session'

vi.mock('./GoogleSignInButton', () => ({
  GoogleSignInButton: () => null,
}))

vi.mock('./FacebookSignInButton', () => ({
  FacebookSignInButton: ({ onAccessToken }: { onAccessToken: (token: string) => void }) => (
    <button onClick={() => onAccessToken('facebook-access-token')} type="button">
      {messages.facebookLogin}
    </button>
  ),
}))

function renderAuthPage(path: '/login' | '/register') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/" element={<p>Trang chủ sau đăng nhập</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  clearAccessToken()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AuthPage', () => {
  it('submits username/password and stores the internal JWT in localStorage', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: 'Login successfully',
          data: { access_token: 'internal-jwt', token_type: 'bearer', user: {} },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderAuthPage('/login')

    await user.type(screen.getByLabelText(messages.username), 'baopham')
    await user.type(screen.getByLabelText(messages.password), 'secret123')
    await user.click(screen.getByRole('button', { name: messages.loginSubmit }))

    expect(await screen.findByText('Trang chủ sau đăng nhập')).toBeTruthy()
    expect(getAccessToken()).toBe('internal-jwt')
    expect(localStorage.getItem('access_token')).toBe('internal-jwt')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      username: 'baopham',
      password: 'secret123',
    })
  })

  it('submits required registration fields including email and navigates to login', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: 'Register successfully', data: {} }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderAuthPage('/register')

    await user.type(screen.getByLabelText(messages.username), 'baopham')
    await user.type(screen.getByLabelText(messages.registerEmail), 'Bao.Pham@Example.com')
    await user.type(screen.getByLabelText(messages.firstName), 'Thai Bao')
    await user.type(screen.getByLabelText(messages.lastName), 'Pham')
    fireEvent.change(screen.getByLabelText(messages.dateOfBirth), {
      target: { value: '2003-01-01' },
    })
    await user.type(screen.getByLabelText(messages.password), 'secret123')
    await user.type(screen.getByLabelText(messages.confirmPassword), 'secret123')
    await user.click(screen.getByRole('button', { name: messages.registerSubmit }))

    expect(await screen.findByText(messages.registerSuccess)).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/register',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          username: 'baopham',
          password: 'secret123',
          first_name: 'Thai Bao',
          last_name: 'Pham',
          dob: '2003-01-01',
          email: 'bao.pham@example.com',
        }),
      }),
    )
  })

  it('validates email format on register and distinguishes 409 email_taken from username conflict', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 'email_taken',
            message: 'Email này đã được dùng cho một tài khoản khác.',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Username already exists' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderAuthPage('/register')

    await user.type(screen.getByLabelText(messages.username), 'baopham')
    await user.type(screen.getByLabelText(messages.registerEmail), 'not-an-email')
    await user.type(screen.getByLabelText(messages.firstName), 'Thai Bao')
    await user.type(screen.getByLabelText(messages.lastName), 'Pham')
    fireEvent.change(screen.getByLabelText(messages.dateOfBirth), {
      target: { value: '2003-01-01' },
    })
    await user.type(screen.getByLabelText(messages.password), 'secret123')
    await user.type(screen.getByLabelText(messages.confirmPassword), 'secret123')
    await user.click(screen.getByRole('button', { name: messages.registerSubmit }))

    expect(screen.getByRole('alert')).toHaveTextContent(messages.registerEmailInvalid)
    expect(fetchMock).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText(messages.registerEmail))
    await user.type(screen.getByLabelText(messages.registerEmail), 'taken@example.com')
    await user.click(screen.getByRole('button', { name: messages.registerSubmit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(messages.emailTaken)

    await user.click(screen.getByRole('button', { name: messages.registerSubmit }))
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.usernameExists)
  })

  it('exchanges Facebook token, stores internal JWT and navigates home', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: 'Facebook login successfully',
          data: { access_token: 'facebook-internal-jwt', token_type: 'bearer', user: {} },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderAuthPage('/login')

    await user.click(screen.getByRole('button', { name: messages.facebookLogin }))

    expect(await screen.findByText('Trang chủ sau đăng nhập')).toBeTruthy()
    expect(getAccessToken()).toBe('facebook-internal-jwt')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/facebook',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ access_token: 'facebook-access-token' }),
      }),
    )
  })
})