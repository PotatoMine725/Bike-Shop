import { type FormEvent, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { isMockApiEnabled } from '@/api/dataMode'
import { BrandLogo } from '@/components/BrandLogo'
import { StoreDatePicker } from '@/components/StoreDatePicker'
import { messages } from '@/lib/messages'
import { useAuthStore } from '@/stores/authStore'

import {
  AuthApiError,
  type AuthUser,
  exchangeFacebookAccessToken,
  exchangeGoogleIdToken,
  fetchCurrentUser,
  loginWithPassword,
  registerWithPassword,
} from './api'
import { FacebookSignInButton } from './FacebookSignInButton'
import { GoogleSignInButton } from './GoogleSignInButton'

interface AuthPageProps {
  mode: 'login' | 'register'
}

const AUTH_SHOWCASE_IMAGE =
  'https://images.unsplash.com/photo-1657124148766-b467e259eda6?auto=format&fit=crop&w=1000&q=85'

const INPUT_CLASS =
  'mt-1.5 block min-h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50 px-3.5 py-2.5 text-base text-neutral-900 transition-colors placeholder:text-neutral-400 focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none sm:text-sm'

// Same rule as `EMAIL_PATTERN` in `backend/app/modules/auth/schemas.py`.
const EMAIL_ATOM = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+"
const EMAIL_LABEL = '[A-Za-z0-9-]+'
const EMAIL_PATTERN = new RegExp(
  `^${EMAIL_ATOM}(\\.${EMAIL_ATOM})*@${EMAIL_LABEL}(\\.${EMAIL_LABEL})+$`,
)

function evaluatePasswordStrength(password: string): number {
  let score = 0
  if (password.length >= 8) score += 1
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1
  if (/\d/.test(password)) score += 1
  if (/[^A-Za-z0-9]/.test(password)) score += 1
  return score
}

// Login responses carry no roles, so ask /auth/me. A failed lookup must not look like a failed login.
async function homePathForSession(): Promise<string> {
  if (isMockApiEnabled()) return '/'
  try {
    const { roles } = await fetchCurrentUser()
    return roles.includes('admin') ? '/admin' : '/'
  } catch {
    return '/'
  }
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    </svg>
  )
}

export function AuthPage({ mode }: AuthPageProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [dob, setDob] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const authState = location.state as {
    registered?: boolean
    sessionExpired?: boolean
    from?: unknown
  } | null
  const registered = authState?.registered === true
  const sessionExpired = authState?.sessionExpired === true
  const requestedPath =
    typeof authState?.from === 'string' &&
    authState.from.startsWith('/') &&
    !authState.from.startsWith('//')
      ? authState.from
      : null

  async function completeLogin(accessToken: string, user: AuthUser) {
    useAuthStore.getState().setSession(accessToken, user)
    navigate(requestedPath ?? (await homePathForSession()), { replace: true })
  }

  async function handleGoogleCredential(idToken: string) {
    setBusy(true)
    setError('')
    try {
      const response = await exchangeGoogleIdToken(idToken)
      await completeLogin(response.data.access_token, response.data.user)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : messages.googleLoginFailure)
    } finally {
      setBusy(false)
    }
  }

  async function handleFacebookAccessToken(accessToken: string) {
    setBusy(true)
    setError('')
    try {
      const response = await exchangeFacebookAccessToken(accessToken)
      await completeLogin(response.data.access_token, response.data.user)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : messages.facebookLoginFailure)
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (mode === 'register') {
      const normalizedEmail = email.trim().toLowerCase()
      if (!EMAIL_PATTERN.test(normalizedEmail)) {
        setError(messages.registerEmailInvalid)
        return
      }
      if (password !== confirmPassword) {
        setError(messages.passwordConfirmationMismatch)
        return
      }
    }

    setBusy(true)
    try {
      if (mode === 'login') {
        const response = await loginWithPassword(username.trim(), password)
        await completeLogin(response.data.access_token, response.data.user)
        return
      }

      await registerWithPassword({
        username: username.trim(),
        password,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        dob,
        email: email.trim().toLowerCase(),
      })
      navigate('/login', { replace: true, state: { registered: true } })
    } catch (reason) {
      if (reason instanceof AuthApiError && mode === 'login' && reason.status === 401) {
        setError(messages.loginInvalid)
      } else if (reason instanceof AuthApiError && mode === 'register' && reason.status === 409) {
        setError(reason.code === 'email_taken' ? messages.emailTaken : messages.usernameExists)
      } else {
        setError(reason instanceof Error ? reason.message : messages.authRequestFailure)
      }
    } finally {
      setBusy(false)
    }
  }

  const isRegister = mode === 'register'
  const strengthScore = evaluatePasswordStrength(password)
  const strengthLabels = [
    messages.authPasswordWeak,
    messages.authPasswordWeak,
    messages.authPasswordFair,
    messages.authPasswordGood,
    messages.authPasswordStrong,
  ]
  const strengthBarColors = [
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
  const confirmMatches = confirmPassword.length > 0 && confirmPassword === password
  const confirmMismatch = confirmPassword.length > 0 && confirmPassword !== password

  return (
    <section
      aria-labelledby="auth-title"
      className="mx-auto w-full max-w-5xl rounded-3xl border border-neutral-200/90 bg-white shadow-2xl shadow-neutral-950/12 ring-1 ring-neutral-950/5"
    >
      <div className="grid lg:grid-cols-[410px_minmax(0,1fr)]">
        {/* Left Full-Bleed Editorial Cycling Cover (compact banner on mobile so form stays above the fold) */}
        <aside className="relative flex flex-col justify-between overflow-hidden rounded-t-3xl bg-neutral-950 px-5 py-5 text-white sm:px-8 sm:py-6 lg:min-h-[340px] lg:rounded-tr-none lg:rounded-l-3xl lg:p-10">
          <img
            src={AUTH_SHOWCASE_IMAGE}
            alt="Xe đạp thể thao Bike Shop"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/70 to-neutral-950/25"
          />

          <div className="relative">
            <div className="inline-flex items-center rounded-full border border-white/20 bg-neutral-950/60 px-3.5 py-1.5 backdrop-blur-sm">
              <BrandLogo size="sm" alwaysLight />
            </div>
          </div>

          <div className="relative mt-auto space-y-5 pt-6 lg:pt-28">
            <div>
              <span className="inline-block h-1 w-10 rounded-full bg-orange-500" />
              <h2 className="mt-2.5 text-xl font-black tracking-tight sm:text-2xl lg:mt-3 lg:text-3xl">
                {isRegister ? messages.authBrandHeadlineRegister : messages.authBrandHeadlineLogin}
              </h2>
              <p className="mt-2 hidden text-sm leading-relaxed text-neutral-200 lg:block">
                {messages.authBrandSubtitle}
              </p>
            </div>

            <ul className="hidden space-y-2.5 text-sm text-neutral-100 lg:block">
              {[
                messages.authBenefitOrders,
                messages.authBenefitCart,
                messages.authBenefitSupport,
              ].map((benefit) => (
                <li key={benefit} className="flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500"
                  />
                  <span className="leading-relaxed">{benefit}</span>
                </li>
              ))}
            </ul>

            <div className="hidden space-y-1 border-t border-white/15 pt-4 text-xs text-neutral-300 lg:block">
              <p>{messages.authSecurityNote}</p>
              <p>
                {messages.footerHotlineLabel}:{' '}
                <span className="font-bold text-white">{messages.footerHotline}</span>
              </p>
            </div>
          </div>
        </aside>

        {/* Right Form Panel */}
        <div className="p-5 sm:p-8 lg:p-12">
          <h1
            id="auth-title"
            className="text-3xl font-black tracking-tight text-neutral-950 uppercase italic"
          >
            {isRegister ? messages.register : messages.login}
          </h1>
          <p className="mt-2 text-sm text-neutral-600">
            {isRegister ? messages.registerDescription : messages.loginDescription}
          </p>

          {registered && !isRegister && (
            <p
              role="status"
              className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
            >
              {messages.registerSuccess}
            </p>
          )}

          {sessionExpired && !isRegister && (
            <p
              role="alert"
              className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
            >
              {messages.sessionExpired}
            </p>
          )}

          <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label
                htmlFor="auth-username"
                className="block text-xs font-semibold text-neutral-700"
              >
                {messages.username}
              </label>
              <input
                id="auth-username"
                autoComplete="username"
                className={INPUT_CLASS}
                minLength={3}
                maxLength={255}
                onChange={(event) => setUsername(event.target.value)}
                required
                value={username}
              />
            </div>

            {isRegister && (
              <div>
                <label htmlFor="auth-email" className="block text-xs font-semibold text-neutral-700">
                  {messages.registerEmail}
                </label>
                <input
                  id="auth-email"
                  type="text"
                  inputMode="email"
                  autoComplete="email"
                  placeholder={messages.registerEmailPlaceholder}
                  className={INPUT_CLASS}
                  maxLength={254}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  value={email}
                />
              </div>
            )}

            {isRegister && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="auth-first-name"
                    className="block text-xs font-semibold text-neutral-700"
                  >
                    {messages.firstName}
                  </label>
                  <input
                    id="auth-first-name"
                    autoComplete="given-name"
                    className={INPUT_CLASS}
                    maxLength={255}
                    onChange={(event) => setFirstName(event.target.value)}
                    required
                    value={firstName}
                  />
                </div>
                <div>
                  <label
                    htmlFor="auth-last-name"
                    className="block text-xs font-semibold text-neutral-700"
                  >
                    {messages.lastName}
                  </label>
                  <input
                    id="auth-last-name"
                    autoComplete="family-name"
                    className={INPUT_CLASS}
                    maxLength={255}
                    onChange={(event) => setLastName(event.target.value)}
                    required
                    value={lastName}
                  />
                </div>
              </div>
            )}

            {isRegister && (
              <div>
                <label htmlFor="auth-dob" className="block text-xs font-semibold text-neutral-700">
                  {messages.dateOfBirth}
                </label>
                <StoreDatePicker id="auth-dob" required value={dob} onChange={setDob} />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-semibold text-neutral-700"
                >
                  {messages.password}
                </label>
                {!isRegister && (
                  <Link
                    to="/forgot-password"
                    className="text-xs font-semibold text-orange-600 transition-colors hover:text-orange-700"
                  >
                    {messages.forgotPassword}
                  </Link>
                )}
              </div>
              <div className="relative mt-1.5">
                <input
                  id="auth-password"
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  className="block min-h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50 py-2.5 pr-11 pl-3.5 text-base text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none sm:text-sm"
                  maxLength={72}
                  minLength={isRegister ? 6 : 1}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                />
                <button
                  type="button"
                  aria-label={showPassword ? messages.authHidePassword : messages.authShowPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700"
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </div>

              {isRegister && (
                <div className="mt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-neutral-500">
                      {messages.authPasswordStrengthLabel}
                    </span>
                    <span
                      className={`font-bold ${
                        password.length > 0 ? strengthTextColors[strengthScore] : 'text-neutral-400'
                      }`}
                    >
                      {password.length > 0 ? strengthLabels[strengthScore] : '—'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                    {[1, 2, 3, 4].map((level) => (
                      <span
                        key={level}
                        className={`h-1.5 rounded-full transition-colors ${
                          password.length > 0 && level <= strengthScore
                            ? strengthBarColors[strengthScore]
                            : 'bg-neutral-200'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {isRegister && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-semibold text-neutral-700"
                >
                  {messages.confirmPassword}
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="auth-confirm-password"
                    autoComplete="new-password"
                    className="block min-h-11 w-full rounded-xl border border-neutral-300 bg-neutral-50 py-2.5 pr-11 pl-3.5 text-base text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none sm:text-sm"
                    maxLength={72}
                    minLength={6}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    required
                    type={showConfirmPassword ? 'text' : 'password'}
                    value={confirmPassword}
                  />
                  <button
                    type="button"
                    aria-label={
                      showConfirmPassword ? messages.authHidePassword : messages.authShowPassword
                    }
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-200/70 hover:text-neutral-700"
                  >
                    <EyeIcon visible={showConfirmPassword} />
                  </button>
                </div>
                <div className="mt-1.5 min-h-4">
                  {confirmMatches && (
                    <p className="text-xs font-semibold text-emerald-600">
                      {messages.authConfirmMatchOk}
                    </p>
                  )}
                  {confirmMismatch && (
                    <p className="text-xs font-semibold text-red-600">
                      {messages.authConfirmMatchError}
                    </p>
                  )}
                </div>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
              >
                {error}
              </p>
            )}

            <button
              className="min-h-11 w-full rounded-xl bg-orange-500 px-5 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={busy}
              type="submit"
            >
              {busy
                ? messages.authProcessing
                : isRegister
                  ? messages.registerSubmit
                  : messages.loginSubmit}
            </button>
          </form>

          {!isRegister && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs font-medium text-neutral-400">
                <span className="h-px flex-1 bg-neutral-200" />
                {messages.orContinueWith}
                <span className="h-px flex-1 bg-neutral-200" />
              </div>
              <div className="space-y-1.5">
                <GoogleSignInButton busy={busy} onCredential={handleGoogleCredential} />
                <FacebookSignInButton busy={busy} onAccessToken={handleFacebookAccessToken} />
              </div>
            </>
          )}

          <p className="mt-6 border-t border-neutral-100 pt-5 text-center text-sm text-neutral-600">
            {isRegister ? messages.hasAccount : messages.noAccount}{' '}
            <Link
              className="font-bold text-orange-600 underline underline-offset-4 transition-colors hover:text-orange-700"
              to={isRegister ? '/login' : '/register'}
            >
              {isRegister ? messages.switchToLogin : messages.switchToRegister}
            </Link>
          </p>
        </div>
      </div>
    </section>
  )
}
