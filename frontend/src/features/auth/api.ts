import { isMockApiEnabled } from '@/api/dataMode'
import { apiClient } from '@/api/client'
import { messages } from '@/lib/messages'

export interface GoogleLoginResponse {
  message: string
  data: {
    access_token: string
    token_type: 'bearer'
    user: {
      id: string
      username: string
      email: string
      first_name: string | null
      last_name: string | null
    }
  }
}

export interface FacebookLoginResponse {
  message: string
  data: {
    access_token: string
    token_type: 'bearer'
    user: {
      id: string
      username: string
      email: string | null
      first_name: string | null
      last_name: string | null
    }
  }
}

export interface AuthUser {
  id: string
  username: string
  first_name: string | null
  last_name: string | null
  dob?: string | null
  roles?: string[]
}

export interface CurrentUser extends AuthUser {
  roles: string[]
}

export interface AuthSessionResponse {
  message: string
  data: {
    access_token: string
    token_type: 'bearer'
    user: AuthUser
  }
}

export interface RegisterRequest {
  username: string
  password: string
  first_name: string
  last_name: string
  dob: string
  email?: string
}

export class AuthApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message)
    this.name = 'AuthApiError'
  }
}

export class GoogleLoginError extends AuthApiError {
  constructor(message: string, status = 500) {
    super(message, status)
    this.name = 'GoogleLoginError'
  }
}

export class FacebookLoginError extends AuthApiError {
  constructor(message: string, status = 500) {
    super(message, status)
    this.name = 'FacebookLoginError'
  }
}

async function postJson<T>(path: string, body: unknown, accessToken?: string): Promise<T> {
  const response = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      code?: unknown
      detail?: unknown
      message?: unknown
    }
    const code = typeof payload.code === 'string' ? payload.code : undefined
    const message =
      typeof payload.message === 'string'
        ? payload.message
        : typeof payload.detail === 'string'
          ? payload.detail
          : messages.authRequestFailure
    throw new AuthApiError(message, response.status, code)
  }
  return (await response.json()) as T
}

export async function fetchCurrentUser(): Promise<CurrentUser> {
  const response = await apiClient.get<CurrentUser>('/auth/me')
  if (!response.data || !Array.isArray(response.data.roles)) {
    throw new Error(messages.adminAuthError)
  }
  return response.data
}

export async function logout(accessToken: string): Promise<void> {
  if (isMockApiEnabled()) return
  await postJson<{ message: string }>('/api/auth/logout', {}, accessToken)
}

export async function loginWithPassword(
  username: string,
  password: string,
): Promise<AuthSessionResponse> {
  if (isMockApiEnabled()) {
    const trimmed = username.trim() || 'an.nguyen'
    return {
      message: 'Login successfully',
      data: {
        access_token: 'mock-access-token',
        token_type: 'bearer',
        user: {
          id: 'mock-user-001',
          username: trimmed,
          first_name: 'An',
          last_name: 'Nguyễn Văn',
          dob: '1998-05-14',
        },
      },
    }
  }
  return postJson('/api/auth/login', { username, password })
}

export async function registerWithPassword(request: RegisterRequest): Promise<{
  message: string
  data: AuthUser
}> {
  if (isMockApiEnabled()) {
    return {
      message: 'Register successfully',
      data: {
        id: 'mock-user-new',
        username: request.username.trim(),
        first_name: request.first_name.trim(),
        last_name: request.last_name.trim(),
        dob: request.dob || null,
      },
    }
  }
  return postJson('/api/auth/register', request)
}

export async function verifyEmailToken(token: string): Promise<{ message: string }> {
  if (isMockApiEnabled()) {
    const trimmed = token.trim()
    if (trimmed === 'expired') {
      throw new AuthApiError(messages.verifyEmailTokenExpired, 400, 'token_expired')
    }
    if (trimmed === 'used') {
      throw new AuthApiError(messages.verifyEmailTokenUsed, 400, 'token_used')
    }
    if (trimmed === 'taken') {
      throw new AuthApiError(messages.emailTaken, 409, 'email_taken')
    }
    if (!trimmed || trimmed === 'invalid') {
      throw new AuthApiError(messages.verifyEmailInvalidToken, 400, 'invalid_token')
    }
    return { message: 'Email verified successfully' }
  }
  return postJson('/api/auth/verify-email', { token: token.trim() })
}

export async function exchangeGoogleIdToken(idToken: string): Promise<GoogleLoginResponse> {
  try {
    return await postJson('/api/auth/google', { id_token: idToken })
  } catch (error) {
    if (!(error instanceof AuthApiError)) throw error
    if (error.status === 401) throw new GoogleLoginError(messages.googleTokenInvalid, 401)
    if (error.status === 409) throw new GoogleLoginError(messages.googleEmailConflict, 409)
    throw new GoogleLoginError(messages.googleLoginFailure, error.status)
  }
}

export async function exchangeFacebookAccessToken(
  accessToken: string,
): Promise<FacebookLoginResponse> {
  try {
    return await postJson('/api/auth/facebook', { access_token: accessToken })
  } catch (error) {
    if (!(error instanceof AuthApiError)) throw error
    if (error.status === 401) {
      throw new FacebookLoginError(messages.facebookTokenInvalid, 401)
    }
    if (error.status === 409) {
      throw new FacebookLoginError(messages.facebookEmailConflict, 409)
    }
    throw new FacebookLoginError(messages.facebookLoginFailure, error.status)
  }
}