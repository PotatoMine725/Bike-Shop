import { Link, useSearchParams } from 'react-router-dom'

import { BrandLogo } from '@/components/BrandLogo'
import { messages } from '@/lib/messages'

import { useVerifyEmail } from './useVerifyEmail'

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''
  const { status, errorMessage, canRetry, confirmVerify } = useVerifyEmail(token)

  return (
    <section
      aria-labelledby="verify-email-title"
      className="mx-auto w-full max-w-xl py-4 sm:py-10"
    >
      <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-xl shadow-neutral-950/8 sm:p-10">
        <div className="flex flex-col items-center text-center">
          <div className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-950 px-4 py-2">
            <BrandLogo size="sm" alwaysLight />
          </div>

          <h1
            id="verify-email-title"
            className="mt-6 text-2xl font-black tracking-tight text-neutral-950 uppercase italic sm:text-3xl"
          >
            {status === 'success' ? messages.verifyEmailSuccessTitle : messages.verifyEmailTitle}
          </h1>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-neutral-600">
            {messages.verifyEmailSubtitle}
          </p>
        </div>

        <div className="mt-7">
          {!token ? (
            <div className="space-y-5 text-center">
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-4 py-4 text-sm font-medium text-red-800"
              >
                {messages.verifyEmailMissingToken}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  to="/login"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-orange-500 px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600"
                >
                  {messages.verifyEmailGoLogin}
                </Link>
                <Link
                  to="/"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 bg-white px-6 py-2.5 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-500 hover:bg-neutral-50"
                >
                  {messages.backHome}
                </Link>
              </div>
            </div>
          ) : status === 'success' ? (
            <div className="space-y-6 text-center">
              <div
                role="status"
                className="flex flex-col items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-5 py-6 text-emerald-900"
              >
                <span
                  aria-hidden="true"
                  className="grid h-12 w-12 place-items-center rounded-full bg-emerald-600 text-white"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-6 w-6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 13l4 4L19 7" />
                  </svg>
                </span>
                <p className="text-sm font-medium leading-relaxed">
                  {messages.verifyEmailSuccessBody}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  to="/login"
                  className="cta-light-sweep inline-flex min-h-11 items-center justify-center rounded-xl bg-orange-500 px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600"
                >
                  {messages.verifyEmailGoLogin}
                </Link>
                <Link
                  to="/"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 bg-white px-6 py-2.5 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-500 hover:bg-neutral-50"
                >
                  {messages.backHome}
                </Link>
              </div>
            </div>
          ) : status === 'error' ? (
            <div className="space-y-6 text-center">
              <div
                role="alert"
                className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-800"
              >
                {errorMessage ?? messages.verifyEmailFailure}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                {canRetry && (
                  <button
                    type="button"
                    onClick={() => void confirmVerify()}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-orange-500 px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600"
                  >
                    {messages.retry}
                  </button>
                )}
                <Link
                  to="/login"
                  className={
                    canRetry
                      ? 'inline-flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 bg-white px-6 py-2.5 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-500 hover:bg-neutral-50'
                      : 'inline-flex min-h-11 items-center justify-center rounded-xl bg-orange-500 px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600'
                  }
                >
                  {messages.verifyEmailGoLogin}
                </Link>
                <Link
                  to="/register"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 bg-white px-6 py-2.5 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-500 hover:bg-neutral-50"
                >
                  {messages.verifyEmailGoRegister}
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-5 text-center">
              <p className="rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3.5 text-sm leading-relaxed text-neutral-700">
                {messages.verifyEmailReadyNote}
              </p>
              <button
                type="button"
                disabled={status === 'submitting'}
                aria-busy={status === 'submitting'}
                onClick={() => void confirmVerify()}
                className="cta-light-sweep inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-6 py-3 text-sm font-bold tracking-wide text-white uppercase transition-colors hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:opacity-65"
              >
                {status === 'submitting' ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                    />
                    <span>{messages.verifyEmailSubmitting}</span>
                  </>
                ) : (
                  messages.verifyEmailSubmit
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
