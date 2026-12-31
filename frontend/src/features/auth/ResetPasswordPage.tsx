import { type FormEvent, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import {
  type ResetPasswordValidationError,
  validateResetPasswordInput,
} from '@/features/auth/passwordRecoveryApi'
import { RecoveryShell } from '@/features/auth/RecoveryShell'
import { useResetPassword } from '@/features/auth/usePasswordRecovery'
import { messages } from '@/lib/messages'

function mapValidationError(code: ResetPasswordValidationError): string {
  if (code === 'missing') return messages.resetPasswordMissing
  if (code === 'weak_password') return messages.resetPasswordWeak
  return messages.resetPasswordConfirmMismatch
}

function evaluateStrength(password: string) {
  const bytes = new TextEncoder().encode(password).length
  const hasLength = password.length >= 8 && bytes <= 72
  const hasUpper = /[A-Z]/.test(password)
  const hasLower = /[a-z]/.test(password)
  const hasNumberSymbol = /\d/.test(password) && /[^A-Za-z0-9]/.test(password)
  const score = [hasLength, hasUpper, hasLower, hasNumberSymbol].filter(Boolean).length
  return { hasLength, hasUpper, hasLower, hasNumberSymbol, score }
}

function PasswordToggleInput({
  id,
  label,
  placeholder,
  value,
  onChange,
}: {
  id: string
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-neutral-800">
        {label}
      </label>
      <div className="relative mt-1.5">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder={placeholder}
          maxLength={72}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 py-3 pr-11 pl-4 text-sm text-neutral-900 placeholder:text-neutral-400 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? messages.resetPasswordHide : messages.resetPasswordShow}
          className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            {visible ? (
              <>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z"
                />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
              </>
            ) : (
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88"
              />
            )}
          </svg>
        </button>
      </div>
    </div>
  )
}

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [precheckExpired, setPrecheckExpired] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetch(`/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`)
      .then((res) => {
        if (!cancelled && !res.ok) {
          setPrecheckExpired(true)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [token])

  const { saveNewPassword, isSaving, completed, tokenExpired, errorMessage, setValidationError } =
    useResetPassword()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validationError = validateResetPasswordInput(newPassword, confirmPassword)
    if (validationError) {
      setValidationError(mapValidationError(validationError))
      return
    }
    saveNewPassword({
      token,
      new_password: newPassword,
      confirm_password: confirmPassword,
    })
  }

  const strength = evaluateStrength(newPassword)
  const strengthLabels = [
    messages.resetPasswordStrengthWeak,
    messages.resetPasswordStrengthWeak,
    messages.resetPasswordStrengthFair,
    messages.resetPasswordStrengthGood,
    messages.resetPasswordStrengthStrong,
  ]
  const strengthBarColors = [
    'bg-neutral-200',
    'bg-red-500',
    'bg-amber-500',
    'bg-sky-500',
    'bg-emerald-500',
  ]
  const confirmOk = confirmPassword.length > 0 && confirmPassword === newPassword
  const confirmMismatch = confirmPassword.length > 0 && confirmPassword !== newPassword

  return (
    <RecoveryShell activeStep={3}>
      {!token || precheckExpired ? (
        <div className="space-y-5">
          <h1 className="text-2xl font-black tracking-tight text-neutral-950 sm:text-3xl">
            {messages.resetPassword}
          </h1>
          <p
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm font-medium text-amber-900"
          >
            {precheckExpired
              ? messages.resetPasswordExpiredToken
              : messages.resetPasswordMissingToken}
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link
              to="/forgot-password"
              className="inline-flex rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-orange-600"
            >
              {messages.resetPasswordRequestNewLink}
            </Link>
            <Link
              to="/login"
              className="text-sm font-semibold text-neutral-700 underline underline-offset-4 hover:text-orange-600"
            >
              {messages.backToLogin}
            </Link>
          </div>
        </div>
      ) : completed ? (
        <div className="space-y-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight text-neutral-950 sm:text-3xl">
              {messages.resetPasswordSuccessTitle}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-neutral-600">
              {messages.resetPasswordSuccessDescription}
            </p>
          </div>
          <Link
            to="/login"
            className="inline-flex rounded-xl bg-orange-500 px-6 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-orange-600"
          >
            {messages.resetPasswordLoginNow}
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-neutral-950 sm:text-3xl">
              {messages.resetPassword}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-neutral-600">
              {messages.resetPasswordSubtitle}
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="space-y-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm font-medium text-red-700"
            >
              <p>{errorMessage}</p>
              {tokenExpired && (
                <Link
                  to="/forgot-password"
                  className="inline-block font-bold text-red-800 underline underline-offset-4 hover:text-orange-600"
                >
                  {messages.resetPasswordRequestNewLink}
                </Link>
              )}
            </div>
          )}

          <form className="space-y-5" onSubmit={handleSubmit} noValidate>
            <div className="space-y-3">
              <PasswordToggleInput
                id="reset-new-password"
                label={messages.resetPasswordNewLabel}
                placeholder={messages.resetPasswordNewPlaceholder}
                value={newPassword}
                onChange={setNewPassword}
              />

              <div className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-neutral-600">
                    {messages.resetPasswordStrengthLabel}
                  </span>
                  <span className="font-bold text-neutral-800">
                    {newPassword ? strengthLabels[strength.score] : '—'}
                  </span>
                </div>

                <div className="mt-2 grid grid-cols-4 gap-1.5" aria-hidden="true">
                  {[1, 2, 3, 4].map((segment) => (
                    <div
                      key={segment}
                      className={`h-1.5 rounded-full transition-colors ${
                        newPassword && strength.score >= segment
                          ? strengthBarColors[strength.score]
                          : 'bg-neutral-200'
                      }`}
                    />
                  ))}
                </div>

                <ul className="mt-3 grid gap-1.5 text-xs sm:grid-cols-2">
                  {[
                    { ok: strength.hasLength, text: messages.resetPasswordRuleLength },
                    { ok: strength.hasUpper, text: messages.resetPasswordRuleUpper },
                    { ok: strength.hasLower, text: messages.resetPasswordRuleLower },
                    { ok: strength.hasNumberSymbol, text: messages.resetPasswordRuleNumberSymbol },
                  ].map((rule) => (
                    <li
                      key={rule.text}
                      className={`flex items-center gap-2 ${
                        rule.ok ? 'font-semibold text-emerald-700' : 'text-neutral-500'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                          rule.ok
                            ? 'bg-emerald-500 text-white'
                            : 'border border-neutral-300 bg-white text-transparent'
                        }`}
                      >
                        ✓
                      </span>
                      <span>{rule.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <PasswordToggleInput
                id="reset-confirm-password"
                label={messages.resetPasswordConfirmLabel}
                placeholder={messages.resetPasswordConfirmPlaceholder}
                value={confirmPassword}
                onChange={setConfirmPassword}
              />
              {confirmOk && (
                <p className="mt-1.5 text-xs font-semibold text-emerald-600">
                  ✓ {messages.resetPasswordConfirmOk}
                </p>
              )}
              {confirmMismatch && (
                <p className="mt-1.5 text-xs font-semibold text-red-600">
                  {messages.resetPasswordConfirmMismatch}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full rounded-xl bg-orange-500 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? messages.resetPasswordSubmitting : messages.resetPasswordSubmit}
            </button>
          </form>
        </div>
      )}
    </RecoveryShell>
  )
}
