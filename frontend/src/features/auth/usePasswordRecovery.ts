import { QueryClient, QueryClientContext, useMutation } from '@tanstack/react-query'
import { useContext, useState } from 'react'

import {
  getRecoveryErrorStatus,
  requestPasswordReset,
  submitPasswordReset,
  type ResetPasswordPayload,
} from '@/features/auth/passwordRecoveryApi'
import { messages } from '@/lib/messages'

const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { mutations: { retry: false } },
})

export function useForgotPassword() {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const mutation = useMutation<void, unknown, string>(
    {
      mutationFn: async (email: string) => {
        setErrorMessage(null)
        await requestPasswordReset(email)
      },
      onSuccess: (_data, email) => {
        setErrorMessage(null)
        setSubmittedEmail(email.trim())
      },
      onError: (error) => {
        const status = getRecoveryErrorStatus(error)
        setErrorMessage(
          status === 429 ? messages.forgotPasswordRateLimited : messages.forgotPasswordError,
        )
      },
    },
    queryClient,
  )

  return {
    sendResetLink: (email: string) => {
      if (mutation.isPending) return
      mutation.mutate(email)
    },
    isSending: mutation.isPending,
    submittedEmail,
    errorMessage,
    resetFlow: () => {
      setSubmittedEmail(null)
      setErrorMessage(null)
    },
    clearError: () => setErrorMessage(null),
  }
}

export function useResetPassword() {
  const contextClient = useContext(QueryClientContext)
  const queryClient = contextClient ?? FALLBACK_QUERY_CLIENT
  const [completed, setCompleted] = useState(false)
  const [tokenExpired, setTokenExpired] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const mutation = useMutation<void, unknown, ResetPasswordPayload>(
    {
      mutationFn: async (payload: ResetPasswordPayload) => {
        setErrorMessage(null)
        setTokenExpired(false)
        await submitPasswordReset(payload)
      },
      onSuccess: () => {
        setCompleted(true)
        setErrorMessage(null)
        setTokenExpired(false)
      },
      onError: (error) => {
        const status = getRecoveryErrorStatus(error)
        if (status === 400 || status === 410) {
          setTokenExpired(true)
          setErrorMessage(messages.resetPasswordExpiredToken)
          return
        }
        setErrorMessage(messages.resetPasswordError)
      },
    },
    queryClient,
  )

  return {
    saveNewPassword: (payload: ResetPasswordPayload) => {
      if (mutation.isPending) return
      mutation.mutate(payload)
    },
    isSaving: mutation.isPending,
    completed,
    tokenExpired,
    errorMessage,
    setValidationError: (message: string) => {
      setTokenExpired(false)
      setErrorMessage(message)
    },
  }
}
