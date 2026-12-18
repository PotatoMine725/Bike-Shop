import { type FormEvent, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { messages } from '@/lib/messages'

import {
  AuthApiError,
  exchangeFacebookAccessToken,
  exchangeGoogleIdToken,
  loginWithPassword,
  registerWithPassword,
} from './api'
import { setAccessToken } from './session'
import { FacebookSignInButton } from './FacebookSignInButton'
import { GoogleSignInButton } from './GoogleSignInButton'

interface AuthPageProps {
  mode: 'login' | 'register'
}

export function AuthPage({ mode }: AuthPageProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [dob, setDob] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const registered = (location.state as { registered?: boolean } | null)?.registered === true

  async function handleGoogleCredential(idToken: string) {
    setBusy(true)
    setError('')
    try {
      const response = await exchangeGoogleIdToken(idToken)
      setAccessToken(response.data.access_token)
      navigate('/', { replace: true })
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
      setAccessToken(response.data.access_token)
      navigate('/', { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : messages.facebookLoginFailure)
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (mode === 'register' && password !== confirmPassword) {
      setError(messages.passwordConfirmationMismatch)
      return
    }

    setBusy(true)
    try {
      if (mode === 'login') {
        const response = await loginWithPassword(username.trim(), password)
        setAccessToken(response.data.access_token)
        navigate('/', { replace: true })
        return
      }

      await registerWithPassword({
        username: username.trim(),
        password,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        dob,
      })
      navigate('/login', { replace: true, state: { registered: true } })
    } catch (reason) {
      if (reason instanceof AuthApiError && mode === 'login' && reason.status === 401) {
        setError(messages.loginInvalid)
      } else if (reason instanceof AuthApiError && mode === 'register' && reason.status === 409) {
        setError(messages.usernameExists)
      } else {
        setError(reason instanceof Error ? reason.message : messages.authRequestFailure)
      }
    } finally {
      setBusy(false)
    }
  }

  const isRegister = mode === 'register'

  return (
    <section className="mx-auto max-w-md px-4 py-10" aria-labelledby="auth-title">
      <h1 id="auth-title" className="text-3xl font-bold text-slate-900">
        {isRegister ? messages.register : messages.login}
      </h1>
      <p className="mt-2 text-slate-600">
        {isRegister ? messages.registerDescription : messages.loginDescription}
      </p>

      {registered && !isRegister && (
        <p role="status" className="mt-5 text-sm text-green-700">
          {messages.registerSuccess}
        </p>
      )}

      <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
        <label className="block text-sm font-medium text-slate-800">
          {messages.username}
          <input
            autoComplete="username"
            className="mt-1 block min-h-11 w-full rounded border border-slate-300 px-3 text-base"
            minLength={3}
            maxLength={255}
            onChange={(event) => setUsername(event.target.value)}
            required
            value={username}
          />
        </label>

        {isRegister && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-800">
              {messages.firstName}
              <input
                autoComplete="given-name"
                className="mt-1 block min-h-11 w-full rounded border border-slate-300 px-3 text-base"
                maxLength={255}
                onChange={(event) => setFirstName(event.target.value)}
                required
                value={firstName}
              />
            </label>
            <label className="block text-sm font-medium text-slate-800">
              {messages.lastName}
              <input
                autoComplete="family-name"
                className="mt-1 block min-h-11 w-full rounded border border-slate-300 px-3 text-base"
                maxLength={255}
                onChange={(event) => setLastName(event.target.value)}
                required
                value={lastName}
              />
            </label>
          </div>
        )}

        {isRegister && (
          <label className="block text-sm font-medium text-slate-800">
            {messages.dateOfBirth}
            <input
              autoComplete="bday"
              className="mt-1 block min-h-11 w-full rounded border border-slate-300 px-3 text-base"
              onChange={(event) => setDob(event.target.value)}
              required
              type="date"
              value={dob}
            />
          </label>
        )}

        <label className="block text-sm font-medium text-slate-800">
          {messages.password}
          <input
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            className="mt-1 block min-h-11 w-full rounded border border-slate-300 px-3 text-base"
            maxLength={72}
            minLength={isRegister ? 6 : 1}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
        </label>

        {isRegister && (
          <label className="block text-sm font-medium text-slate-800">
            {messages.confirmPassword}
            <input
              autoComplete="new-password"
              className="mt-1 block min-h-11 w-full rounded border border-slate-300 px-3 text-base"
              maxLength={72}
              minLength={6}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              type="password"
              value={confirmPassword}
            />
          </label>
        )}

        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          className="min-h-11 w-full rounded bg-blue-700 px-4 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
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
          <div className="my-6 flex items-center gap-3 text-xs text-slate-500">
            <span className="h-px flex-1 bg-slate-200" />
            {messages.orContinueWith}
            <span className="h-px flex-1 bg-slate-200" />
          </div>
          <GoogleSignInButton busy={busy} onCredential={handleGoogleCredential} />
          <div className="mt-3">
            <FacebookSignInButton busy={busy} onAccessToken={handleFacebookAccessToken} />
          </div>
        </>
      )}

      <p className="mt-7 text-sm text-slate-600">
        {isRegister ? messages.hasAccount : messages.noAccount}{' '}
        <Link
          className="font-semibold text-blue-700 underline underline-offset-2"
          to={isRegister ? '/login' : '/register'}
        >
          {isRegister ? messages.switchToLogin : messages.switchToRegister}
        </Link>
      </p>
    </section>
  )
}