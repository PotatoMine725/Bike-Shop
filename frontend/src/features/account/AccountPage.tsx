import { type FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import {
  type AccountProfile,
  type PasswordValidationError,
  validateChangePasswordInput,
} from '@/features/account/accountApi'
import {
  useAccountLogout,
  useAccountProfile,
  useChangePassword,
} from '@/features/account/useAccount'
import { messages } from '@/lib/messages'

function formatFullName(profile: AccountProfile): string {
  const full = [profile.last_name, profile.first_name].filter(Boolean).join(' ').trim()
  return full || profile.username
}

function getInitials(profile: AccountProfile): string {
  const parts = formatFullName(profile).split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
  }
  return profile.username.slice(0, 2).toUpperCase()
}

function formatDob(dob: string | null): string {
  if (!dob) return messages.accountNotProvided
  const parsed = new Date(`${dob}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return dob
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(parsed)
}

function mapValidationError(code: PasswordValidationError): string {
  if (code === 'missing') return messages.accountPasswordMissing
  if (code === 'weak_password') return messages.accountPasswordWeak
  return messages.accountPasswordMismatch
}

function evaluatePasswordRules(password: string) {
  const bytes = new TextEncoder().encode(password).length
  const hasLength = password.length >= 8 && bytes <= 72
  const hasUpper = /[A-Z]/.test(password)
  const hasLower = /[a-z]/.test(password)
  const hasNumberAndSymbol = /\d/.test(password) && /[^A-Za-z0-9]/.test(password)
  const score = [hasLength, hasUpper, hasLower, hasNumberAndSymbol].filter(Boolean).length
  return { hasLength, hasUpper, hasLower, hasNumberAndSymbol, score }
}

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </svg>
  ) : (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88"
      />
    </svg>
  )
}

function PasswordInputField({
  id,
  label,
  placeholder,
  autoComplete,
  value,
  onChange,
}: {
  id: string
  label: string
  placeholder: string
  autoComplete: string
  value: string
  onChange: (value: string) => void
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-bold tracking-wider text-neutral-700 uppercase"
      >
        {label}
      </label>
      <div className="relative mt-1.5">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          maxLength={72}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full rounded-xl border border-neutral-300 bg-neutral-50/50 py-3 pr-11 pl-4 text-sm text-neutral-900 placeholder:text-neutral-400 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? messages.accountHidePassword : messages.accountShowPassword}
          className="absolute top-1/2 right-3 -translate-y-1/2 rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
        >
          <EyeIcon open={visible} />
        </button>
      </div>
    </div>
  )
}

export function AccountPage() {
  const navigate = useNavigate()
  const { profile, isLoading, isAuthRequired, isError, retry, markAuthRequired } =
    useAccountProfile()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const { submitPasswordChange, isSubmitting, feedback, setValidationError } = useChangePassword({
    onSuccess: () => {
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    },
    onAuthRequired: markAuthRequired,
  })

  const { logout, isLoggingOut, logoutError } = useAccountLogout(() => {
    markAuthRequired()
    navigate('/login')
  })

  function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const payload = {
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    }
    const validationError = validateChangePasswordInput(payload)
    if (validationError) {
      setValidationError(mapValidationError(validationError))
      return
    }
    submitPasswordChange(payload)
  }

  const rules = evaluatePasswordRules(newPassword)
  const strengthLabels = [
    messages.accountStrengthWeak,
    messages.accountStrengthWeak,
    messages.accountStrengthFair,
    messages.accountStrengthGood,
    messages.accountStrengthStrong,
  ]
  const strengthColors = [
    'bg-neutral-200',
    'bg-red-500',
    'bg-amber-500',
    'bg-sky-500',
    'bg-emerald-500',
  ]
  const strengthTextColors = [
    'text-neutral-400',
    'text-red-600',
    'text-amber-600',
    'text-sky-600',
    'text-emerald-600',
  ]

  const confirmMatches = confirmPassword.length > 0 && confirmPassword === newPassword
  const confirmMismatch = confirmPassword.length > 0 && confirmPassword !== newPassword

  return (
    <div className="space-y-8">
      <section data-store-banner="" className="relative overflow-hidden rounded-3xl bg-neutral-950 px-6 py-8 text-white shadow-lg sm:px-10 sm:py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-orange-500/20 blur-3xl"
        />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-5">
            {profile && (
              <div
                aria-hidden="true"
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-orange-500/80 bg-neutral-900 text-xl font-black tracking-tight text-orange-400 shadow-inner"
              >
                {getInitials(profile)}
              </div>
            )}
            <div>
              <p className="text-xs font-bold tracking-widest text-orange-500 uppercase">
                {messages.accountEyebrow}
              </p>
              <h1 className="mt-1 text-3xl font-black tracking-tight uppercase italic sm:text-4xl">
                {messages.account}
              </h1>
              <p className="mt-1.5 max-w-xl text-sm text-neutral-300">{messages.accountSubtitle}</p>
            </div>
          </div>

          {profile && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-bold text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {messages.accountStatusActive}
              </span>
              <span className="rounded-full border border-neutral-700 bg-neutral-900 px-3.5 py-1.5 font-mono text-xs text-neutral-300">
                @{profile.username}
              </span>
            </div>
          )}
        </div>
      </section>

      {isAuthRequired ? (
        <div className="rounded-3xl border border-neutral-200 bg-neutral-50 p-10 text-center">
          <p className="text-base font-semibold text-neutral-800">{messages.accountAuthRequired}</p>
          <Link
            to="/login"
            className="mt-5 inline-flex rounded-xl bg-orange-500 px-6 py-3 text-xs font-bold tracking-wider text-white uppercase shadow-sm hover:bg-orange-600"
          >
            {messages.login}
          </Link>
        </div>
      ) : isLoading ? (
        <div role="status" className="rounded-3xl border border-neutral-200 bg-white p-12 text-center">
          <div
            aria-hidden="true"
            className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-neutral-200 border-t-orange-500"
          />
          <p className="mt-4 text-sm font-medium text-neutral-600">{messages.accountLoading}</p>
        </div>
      ) : isError || !profile ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800"
        >
          <p className="text-sm font-medium">{messages.accountLoadError}</p>
          <button
            type="button"
            onClick={retry}
            className="rounded-lg bg-red-700 px-4 py-2 text-xs font-bold tracking-wide text-white uppercase hover:bg-red-800"
          >
            {messages.retry}
          </button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
          <aside className="space-y-6">
            <section className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-neutral-100 pb-4">
                <h2 className="text-sm font-black tracking-wider text-neutral-950 uppercase">
                  {messages.accountProfileTitle}
                </h2>
                <span className="rounded-md bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-orange-600 uppercase">
                  {messages.accountStatusActive}
                </span>
              </div>

              <dl className="mt-5 space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                    </svg>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-neutral-500">
                      {messages.accountFullNameLabel}
                    </dt>
                    <dd className="mt-0.5 text-base font-bold text-neutral-950">
                      {formatFullName(profile)}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Zm0 0c0 1.657 1.007 3 2.25 3S21 13.657 21 12a9 9 0 1 0-2.636 6.364M16.5 12V8.25" />
                    </svg>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-neutral-500">
                      {messages.accountUsernameLabel}
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold text-neutral-900">
                      {profile.username}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                    </svg>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-neutral-500">
                      {messages.accountDobLabel}
                    </dt>
                    <dd className="mt-0.5 text-sm font-semibold text-neutral-900">
                      {formatDob(profile.dob)}
                    </dd>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-600">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
                    </svg>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-neutral-500">Email</dt>
                    <dd className="mt-0.5 text-sm font-semibold text-neutral-900">
                      {profile.email || messages.accountNotProvided}
                    </dd>
                  </div>
                </div>
              </dl>

              {logoutError && (
                <p
                  role="alert"
                  className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
                >
                  {logoutError}
                </p>
              )}

              <div className="mt-6 border-t border-neutral-100 pt-5">
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={logout}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50/50 px-4 py-2.5 text-xs font-bold tracking-wider text-red-700 uppercase transition-colors hover:border-red-300 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
                  </svg>
                  {isLoggingOut ? messages.accountLoggingOut : messages.logout}
                </button>
              </div>
            </section>

            <section className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm">
              <h2 className="text-sm font-black tracking-wider text-neutral-950 uppercase">
                {messages.accountQuickLinksTitle}
              </h2>
              <div className="mt-4 space-y-2.5">
                <Link
                  to="/account/orders"
                  aria-label={messages.accountViewOrders}
                  className="group flex items-center justify-between rounded-2xl border border-neutral-200 bg-neutral-50/60 p-4 transition-all hover:border-orange-500 hover:bg-orange-50/40"
                >
                  <div>
                    <p className="text-sm font-bold text-neutral-950 group-hover:text-orange-600">
                      {messages.accountViewOrders}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      {messages.accountViewOrdersHint}
                    </p>
                  </div>
                  <span aria-hidden="true" className="text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-orange-500">
                    →
                  </span>
                </Link>

                <Link
                  to="/cart"
                  className="group flex items-center justify-between rounded-2xl border border-neutral-200 bg-neutral-50/60 p-4 transition-all hover:border-orange-500 hover:bg-orange-50/40"
                >
                  <div>
                    <p className="text-sm font-bold text-neutral-950 group-hover:text-orange-600">
                      {messages.accountViewCart}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      {messages.accountViewCartHint}
                    </p>
                  </div>
                  <span aria-hidden="true" className="text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-orange-500">
                    →
                  </span>
                </Link>

                <Link
                  to="/products"
                  className="group flex items-center justify-between rounded-2xl border border-neutral-200 bg-neutral-50/60 p-4 transition-all hover:border-orange-500 hover:bg-orange-50/40"
                >
                  <div>
                    <p className="text-sm font-bold text-neutral-950 group-hover:text-orange-600">
                      {messages.accountViewProducts}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      {messages.accountViewProductsHint}
                    </p>
                  </div>
                  <span aria-hidden="true" className="text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-orange-500">
                    →
                  </span>
                </Link>
              </div>
            </section>
          </aside>

          <section className="rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-start gap-4 border-b border-neutral-100 pb-6">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-neutral-950 text-orange-500">
                <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                </svg>
              </div>
              <div>
                <h2 className="text-xl font-black tracking-tight text-neutral-950 uppercase">
                  {messages.accountSecurityTitle}
                </h2>
                <p className="mt-1 text-sm text-neutral-500">
                  {messages.accountSecurityDescription}
                </p>
              </div>
            </div>

            {feedback && (
              <div
                role="alert"
                className={`mt-6 rounded-2xl border px-4 py-3.5 text-sm font-semibold ${
                  feedback.kind === 'error'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {feedback.message}
              </div>
            )}

            <form className="mt-6 space-y-5" onSubmit={handlePasswordSubmit} noValidate>
              <PasswordInputField
                id="account-current-password"
                label={messages.accountCurrentPasswordLabel}
                placeholder={messages.accountCurrentPasswordPlaceholder}
                autoComplete="current-password"
                value={currentPassword}
                onChange={setCurrentPassword}
              />

              <div className="space-y-3">
                <PasswordInputField
                  id="account-new-password"
                  label={messages.accountNewPasswordLabel}
                  placeholder={messages.accountNewPasswordPlaceholder}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={setNewPassword}
                />

                <div className="rounded-2xl border border-neutral-200 bg-neutral-50/70 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold tracking-wide text-neutral-600 uppercase">
                      {messages.accountStrengthLabel}
                    </span>
                    <span className={`font-bold ${strengthTextColors[newPassword ? rules.score : 0]}`}>
                      {newPassword ? strengthLabels[rules.score] : '—'}
                    </span>
                  </div>

                  <div className="mt-2.5 grid grid-cols-4 gap-1.5" aria-hidden="true">
                    {[1, 2, 3, 4].map((segment) => (
                      <div
                        key={segment}
                        className={`h-1.5 rounded-full transition-colors ${
                          newPassword && rules.score >= segment
                            ? strengthColors[rules.score]
                            : 'bg-neutral-200'
                        }`}
                      />
                    ))}
                  </div>

                  <ul className="mt-3.5 grid gap-1.5 text-xs sm:grid-cols-2">
                    {[
                      { ok: rules.hasLength, text: messages.accountRuleLength },
                      { ok: rules.hasUpper, text: messages.accountRuleUpper },
                      { ok: rules.hasLower, text: messages.accountRuleLower },
                      { ok: rules.hasNumberAndSymbol, text: messages.accountRuleNumberAndSymbol },
                    ].map((rule) => (
                      <li
                        key={rule.text}
                        className={`flex items-center gap-2 transition-colors ${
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
                <PasswordInputField
                  id="account-confirm-password"
                  label={messages.accountConfirmPasswordLabel}
                  placeholder={messages.accountConfirmPasswordPlaceholder}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                />
                {confirmMatches && (
                  <p className="mt-1.5 text-xs font-semibold text-emerald-600">
                    ✓ {messages.accountConfirmMatchOk}
                  </p>
                )}
                {confirmMismatch && (
                  <p className="mt-1.5 text-xs font-semibold text-red-600">
                    {messages.accountConfirmMatchError}
                  </p>
                )}
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex w-full items-center justify-center rounded-xl bg-orange-500 px-6 py-3.5 text-xs font-black tracking-wider text-white uppercase shadow-sm transition-all hover:bg-orange-600 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-w-[220px]"
                >
                  {isSubmitting
                    ? messages.accountUpdatingPassword
                    : messages.accountUpdatePasswordSubmit}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
