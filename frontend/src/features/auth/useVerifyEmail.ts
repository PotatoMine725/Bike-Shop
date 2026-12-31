import { useCallback, useRef, useState } from 'react'

import { messages } from '@/lib/messages'

import { AuthApiError, verifyEmailToken } from './api'

export type VerifyEmailStatus = 'idle' | 'submitting' | 'success' | 'error'

function mapVerifyEmailError(error: unknown): string {
  if (error instanceof AuthApiError) {
    if (error.code === 'invalid_token') return messages.verifyEmailInvalidToken
    if (error.code === 'token_used') return messages.verifyEmailTokenUsed
    if (error.code === 'token_expired') return messages.verifyEmailTokenExpired
    if (error.code === 'email_taken' || error.status === 409) return messages.emailTaken
    if (error.message) return error.message
  }
  return messages.verifyEmailFailure
}

export function useVerifyEmail(token: string) {
  const [status, setStatus] = useState<VerifyEmailStatus>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const submittedTokenRef = useRef<string | null>(null)

  const confirmVerify = useCallback(async () => {
    const trimmed = token.trim()
    if (!trimmed) return
    // One-time token: guard against double-clicks or StrictMode re-invocation on the same visit.
    if (submittedTokenRef.current === trimmed) return
    submittedTokenRef.current = trimmed
    setStatus('submitting')
    setErrorMessage(null)
    try {
      await verifyEmailToken(trimmed)
      setStatus('success')
    } catch (reason) {
      setStatus('error')
      setErrorMessage(mapVerifyEmailError(reason))
    }
  }, [token])

  return {
    status,
    errorMessage,
    confirmVerify,
  }
}
