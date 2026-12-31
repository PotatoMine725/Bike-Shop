import { ApiError, apiClient } from '@/api/client'
import { isMockApiEnabled } from '@/api/dataMode'

export interface AccountProfile {
  id: string
  username: string
  email?: string | null
  first_name: string | null
  last_name: string | null
  dob: string | null
}

export interface ChangePasswordPayload {
  current_password: string
  new_password: string
  confirm_password: string
}

export type PasswordValidationError = 'missing' | 'weak_password' | 'mismatch'

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/

export function validateChangePasswordInput(
  payload: ChangePasswordPayload,
): PasswordValidationError | null {
  if (!payload.current_password || !payload.new_password || !payload.confirm_password) {
    return 'missing'
  }
  const utf8Bytes = new TextEncoder().encode(payload.new_password).length
  if (utf8Bytes > 72 || !STRONG_PASSWORD_REGEX.test(payload.new_password)) {
    return 'weak_password'
  }
  if (payload.new_password !== payload.confirm_password) {
    return 'mismatch'
  }
  return null
}

export function getApiErrorStatus(error: unknown): number | null {
  if (error instanceof ApiError) {
    return error.status
  }
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status
    return typeof status === 'number' ? status : null
  }
  return null
}

export function isUnauthorizedError(error: unknown): boolean {
  return getApiErrorStatus(error) === 401
}

export const MOCK_ACCOUNT_PROFILE: AccountProfile = {
  id: 'mock-user-001',
  username: 'an.nguyen',
  first_name: 'An',
  last_name: 'Nguyễn Văn',
  dob: '1998-05-14',
}

export async function fetchAccountProfile(signal?: AbortSignal): Promise<AccountProfile> {
  if (isMockApiEnabled()) {
    return MOCK_ACCOUNT_PROFILE
  }

  const response = await apiClient.get<AccountProfile>('/auth/me', { signal })
  return response.data
}

export async function changeAccountPassword(payload: ChangePasswordPayload): Promise<void> {
  if (isMockApiEnabled()) {
    return
  }

  await apiClient.post('/auth/change-password', payload)
}

export async function logoutAccount(): Promise<void> {
  if (isMockApiEnabled()) {
    return
  }

  await apiClient.post('/auth/logout')
}
