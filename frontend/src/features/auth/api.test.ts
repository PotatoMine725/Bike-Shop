import {
  exchangeGoogleIdToken,
  GoogleLoginError,
  loginWithPassword,
  registerWithPassword,
} from './api'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Google login API', () => {
  it('sends Google ID token and returns the internal access token response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: 'Google login successfully',
          data: {
            access_token: 'internal-jwt',
            token_type: 'bearer',
            user: {
              id: 'user-id',
              username: 'google-user',
              email: 'user@example.com',
              first_name: 'Google',
              last_name: 'User',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await exchangeGoogleIdToken('google-id-token')

    expect(fetchMock).toHaveBeenCalledWith('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: 'google-id-token' }),
    })
    expect(result.data.access_token).toBe('internal-jwt')
  })

  it('returns a safe error for an email already linked to another account', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: 'Existing account conflict' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )

    await expect(exchangeGoogleIdToken('google-id-token')).rejects.toBeInstanceOf(
      GoogleLoginError,
    )
  })

  it('sends password login credentials to the existing auth endpoint', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'Login successfully', data: {} }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )

    await loginWithPassword('baopham', 'secret123')
    expect(fetch).toHaveBeenCalledWith('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'baopham', password: 'secret123' }),
    })
  })

  it('sends all backend-required registration fields', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'Register successfully', data: {} }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )

    const request = {
      username: 'baopham',
      password: 'secret123',
      first_name: 'Thai Bao',
      last_name: 'Pham',
      dob: '2003-01-01',
    }
    await registerWithPassword(request)
    expect(fetch).toHaveBeenCalledWith('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    })
  })
})