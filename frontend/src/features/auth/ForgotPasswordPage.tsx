import { type FormEvent, useState } from 'react'
import { Link } from 'react-router-dom'

import { isValidRecoveryEmail } from '@/features/auth/passwordRecoveryApi'
import { RecoveryShell } from '@/features/auth/RecoveryShell'
import { useForgotPassword } from '@/features/auth/usePasswordRecovery'
import { messages } from '@/lib/messages'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [touched, setTouched] = useState(false)
  const [emailError, setEmailError] = useState<string | null>(null)

  const { sendResetLink, isSending, submittedEmail, errorMessage, resetFlow, clearError } =
    useForgotPassword()

  function validateEmail(value: string): boolean {
    if (!isValidRecoveryEmail(value)) {
      setEmailError(messages.recoveryEmailInvalid)
      return false
    }
    setEmailError(null)
    return true
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTouched(true)
    if (!validateEmail(email)) return
    sendResetLink(email)
  }

  return (
    <RecoveryShell activeStep={submittedEmail ? 2 : 1}>
      {submittedEmail ? (
        <div className="space-y-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"
              />
            </svg>
          </div>

          <div>
            <h1 className="text-2xl font-black tracking-tight text-neutral-950 sm:text-3xl">
              {messages.forgotPasswordSentTitle}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-neutral-600">
              {messages.forgotPasswordSentDescriptionPrefix}{' '}
              <strong className="font-semibold text-neutral-950">{submittedEmail}</strong>
              {messages.forgotPasswordSentDescriptionSuffix}
            </p>
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            >
              {errorMessage}
            </p>
          )}

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              disabled={isSending}
              onClick={() => sendResetLink(submittedEmail)}
              className="rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSending ? messages.forgotPasswordSubmitting : messages.forgotPasswordResend}
            </button>
            <button
              type="button"
              onClick={resetFlow}
              className="rounded-xl border border-neutral-300 bg-white px-5 py-3 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-500"
            >
              {messages.forgotPasswordTryAnotherEmail}
            </button>
          </div>

          <div className="border-t border-neutral-100 pt-5">
            <Link
              to="/login"
              className="text-sm font-semibold text-neutral-700 underline underline-offset-4 hover:text-orange-600"
            >
              {messages.backToLogin}
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-neutral-950 sm:text-3xl">
              {messages.forgotPassword}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-neutral-600">
              {messages.forgotPasswordSubtitle}
            </p>
          </div>

          {errorMessage && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            >
              {errorMessage}
            </p>
          )}

          <form className="space-y-5" onSubmit={handleSubmit} noValidate>
            <div>
              <label
                htmlFor="forgot-password-email"
                className="block text-sm font-semibold text-neutral-800"
              >
                {messages.recoveryEmailLabel}
              </label>
              <input
                id="forgot-password-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder={messages.recoveryEmailPlaceholder}
                maxLength={255}
                value={email}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? 'forgot-password-email-error' : undefined}
                onChange={(event) => {
                  const next = event.target.value
                  setEmail(next)
                  clearError()
                  if (touched) validateEmail(next)
                }}
                onBlur={() => {
                  if (email.trim()) {
                    setTouched(true)
                    validateEmail(email)
                  }
                }}
                className={`mt-1.5 w-full rounded-xl border px-4 py-3 text-sm text-neutral-900 placeholder:text-neutral-400 transition-colors focus:outline-none ${
                  emailError
                    ? 'border-red-400 bg-red-50/30 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
                    : 'border-neutral-300 bg-neutral-50/50 focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20'
                }`}
              />
              {emailError && (
                <p
                  id="forgot-password-email-error"
                  role="alert"
                  className="mt-1.5 text-xs font-medium text-red-600"
                >
                  {emailError}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSending}
              className="w-full rounded-xl bg-orange-500 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSending ? messages.forgotPasswordSubmitting : messages.forgotPasswordSubmit}
            </button>
          </form>

          <div className="border-t border-neutral-100 pt-5">
            <Link
              to="/login"
              className="text-sm font-semibold text-neutral-700 underline underline-offset-4 hover:text-orange-600"
            >
              {messages.backToLogin}
            </Link>
          </div>
        </div>
      )}
    </RecoveryShell>
  )
}
