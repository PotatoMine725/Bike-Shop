import { ApiError, apiClient } from '@/api/client'
import { isMockApiEnabled } from '@/api/dataMode'

export interface ResetPasswordPayload {
  token: string
  new_password: string
  confirm_password: string
}

export type ResetPasswordValidationError = 'missing' | 'weak_password' | 'mismatch'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/

export function isValidRecoveryEmail(email: string): boolean {
  const trimmed = email.trim()
  return trimmed.length <= 255 && EMAIL_REGEX.test(trimmed)
}

export function validateResetPasswordInput(
  newPassword: string,
  confirmPassword: string,
): ResetPasswordValidationError | null {
  if (!newPassword || !confirmPassword) {
    return 'missing'
  }
  const utf8Bytes = new TextEncoder().encode(newPassword).length
  if (utf8Bytes > 72 || !STRONG_PASSWORD_REGEX.test(newPassword)) {
    return 'weak_password'
  }
  if (newPassword !== confirmPassword) {
    return 'mismatch'
  }
  return null
}

export function getRecoveryErrorStatus(error: unknown): number | null {
  if (error instanceof ApiError) {
    return error.status
  }
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status
    return typeof status === 'number' ? status : null
  }
  return null
}

export async function requestPasswordReset(email: string): Promise<void> {
  if (isMockApiEnabled()) {
    return
  }

  await apiClient.post('/auth/forgot-password', { email: email.trim() })
}

export async function submitPasswordReset(payload: ResetPasswordPayload): Promise<void> {
  if (isMockApiEnabled()) {
    return
  }

  await apiClient.post('/auth/reset-password', payload)
}
