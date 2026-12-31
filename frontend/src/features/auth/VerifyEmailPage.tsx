import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { apiClient } from '@/api/client'
import { messages } from '@/lib/messages'

type VerifyState = 'loading' | 'success' | 'error'

const verifiedTokens = new Set<string>()

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''
  const [state, setState] = useState<VerifyState>(token ? 'loading' : 'error')
  const [errorMessage, setErrorMessage] = useState<string>(
    token ? '' : 'Liên kết xác thực không hợp lệ hoặc bị thiếu token.',
  )

  useEffect(() => {
    if (!token || verifiedTokens.has(token)) return
    verifiedTokens.add(token)

    apiClient
      .post('/auth/verify-email', { token })
      .then(() => {
        setState('success')
      })
      .catch((err: unknown) => {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Không thể xác thực email. Liên kết có thể đã hết hạn.',
        )
        setState('error')
      })
  }, [token])

  return (
    <section className="mx-auto max-w-lg py-10 sm:py-16">
      <div className="rounded-3xl border border-neutral-200/90 bg-white px-6 py-10 text-center shadow-sm sm:px-10">
        {state === 'loading' && (
          <>
            <h1 className="text-xl font-bold text-neutral-950">Đang xác thực email…</h1>
            <p className="mt-2 text-sm text-neutral-600">Vui lòng chờ trong giây lát.</p>
          </>
        )}

        {state === 'success' && (
          <>
            <h1 className="text-2xl font-black text-neutral-950">Xác thực email thành công</h1>
            <p className="mt-3 text-sm text-neutral-600">
              Email của bạn đã được xác thực. Bây giờ bạn có thể đăng nhập hoặc sử dụng tính năng quên mật khẩu.
            </p>
            <div className="mt-6">
              <Link
                to="/login"
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-orange-500 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-orange-600"
              >
                {messages.login}
              </Link>
            </div>
          </>
        )}

        {state === 'error' && (
          <>
            <h1 className="text-2xl font-black text-neutral-950">Xác thực email thất bại</h1>
            <p className="mt-3 text-sm text-red-600">{errorMessage}</p>
            <div className="mt-6">
              <Link
                to="/"
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 bg-white px-6 py-2.5 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-500 hover:bg-neutral-50"
              >
                {messages.backHome}
              </Link>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
