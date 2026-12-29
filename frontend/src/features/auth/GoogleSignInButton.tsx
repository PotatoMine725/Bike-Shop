import { useEffect, useRef, useState } from 'react'

import { messages } from '@/lib/messages'

interface GoogleCredentialResponse {
  credential: string
}

interface GoogleIdentityApi {
  accounts: {
    id: {
      initialize(options: {
        client_id: string
        callback(response: GoogleCredentialResponse): void
      }): void
      renderButton(
        parent: HTMLElement,
        options: {
          theme: 'outline'
          size: 'large'
          text: 'continue_with' | 'signin_with'
          shape?: 'rectangular' | 'pill'
          locale?: string
          width: number
        },
      ): void
    }
  }
}

declare global {
  interface Window {
    google?: GoogleIdentityApi
  }
}

interface GoogleSignInButtonProps {
  onCredential: (idToken: string) => void
  busy: boolean
}

let googleScriptPromise: Promise<GoogleIdentityApi> | undefined

function loadGoogleIdentity(): Promise<GoogleIdentityApi> {
  if (window.google) return Promise.resolve(window.google)
  if (googleScriptPromise) return googleScriptPromise

  googleScriptPromise = new Promise<GoogleIdentityApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.onload = () => {
      if (window.google) resolve(window.google)
      else reject(new Error(messages.googleLoginUnavailable))
    }
    script.onerror = () => reject(new Error(messages.googleLoginConnectionError))
    document.head.append(script)
  }).catch((error: unknown) => {
    googleScriptPromise = undefined
    throw error
  })

  return googleScriptPromise
}

export function GoogleSignInButton({ onCredential, busy }: GoogleSignInButtonProps) {
  const gsiHostRef = useRef<HTMLDivElement>(null)
  const callbackRef = useRef(onCredential)
  const [loadError, setLoadError] = useState('')
  const [configNotice, setConfigNotice] = useState(false)
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID

  useEffect(() => {
    callbackRef.current = onCredential
  }, [onCredential])

  useEffect(() => {
    let active = true
    if (!clientId) {
      return () => {
        active = false
      }
    }

    void loadGoogleIdentity()
      .then((google) => {
        if (!active || !gsiHostRef.current) return
        google.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) => {
            if (!active) return
            callbackRef.current(credential)
          },
        })
        gsiHostRef.current.innerHTML = ''
        const measured = Math.floor(gsiHostRef.current.getBoundingClientRect().width)
        const buttonWidth = measured > 0 ? Math.min(400, Math.max(240, measured)) : 320
        google.accounts.id.renderButton(gsiHostRef.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'pill',
          locale: 'vi',
          width: buttonWidth,
        })
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : messages.googleLoginUnavailable)
        }
      })

    return () => {
      active = false
    }
  }, [clientId])

  const isBusy = busy
  const hasLiveGsi = Boolean(clientId && !loadError)

  return (
    <div aria-busy={isBusy}>
      <div className="group relative w-full">
        {/* Lucian #401 animated visual Google pill button */}
        <button
          type="button"
          disabled={isBusy}
          tabIndex={hasLiveGsi ? -1 : 0}
          onClick={() => {
            if (!clientId) setConfigNotice(true)
          }}
          className={`oauth-pill flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[#c7c2b8] bg-white px-4 text-sm font-semibold text-[#1f1f1f] hover:border-[#9e978b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-default ${
            isBusy ? 'is-busy' : ''
          }`}
        >
          <span className="oauth-ic" aria-hidden="true">
            <svg className="oauth-logo" viewBox="0 0 48 48">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <svg className="oauth-arc" viewBox="0 0 20 20">
              <g>
                <circle cx="10" cy="10" r="8" stroke="#EA4335" strokeDashoffset="0" />
                <circle cx="10" cy="10" r="8" stroke="#4285F4" strokeDashoffset="-12.57" />
                <circle cx="10" cy="10" r="8" stroke="#34A853" strokeDashoffset="-25.13" />
                <circle cx="10" cy="10" r="8" stroke="#FBBC05" strokeDashoffset="-37.7" />
              </g>
            </svg>
            <svg className="oauth-ck" viewBox="0 0 20 20">
              <path stroke="#34A853" d="M4.8 10.4l3.4 3.4 7-7.4" />
            </svg>
          </span>

          <span className="oauth-lb">
            <span className="s0">{messages.googleLoginButton}</span>
            <span className="s1" aria-hidden="true">
              {messages.googleLoginLoading}
            </span>
            <span className="s2" aria-hidden="true">
              {messages.oauthSignedIn}
            </span>
          </span>
        </button>

        {/* Transparent official Google Identity Services iframe overlay for real id_token flow */}
        {hasLiveGsi && (
          <div
            ref={gsiHostRef}
            className={`absolute inset-0 z-10 flex items-center justify-center overflow-hidden rounded-full opacity-[0.01] ${
              isBusy ? 'pointer-events-none' : 'cursor-pointer'
            }`}
          />
        )}
      </div>

      <div className="mt-1.5 min-h-4">
        {(loadError || configNotice) && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {loadError || messages.googleLoginNotConfigured}
          </p>
        )}
      </div>
    </div>
  )
}
