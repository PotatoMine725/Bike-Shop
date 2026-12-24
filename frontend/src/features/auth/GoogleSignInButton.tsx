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
        options: { theme: 'outline'; size: 'large'; text: 'continue_with'; width: number },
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

function GoogleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.77H1.41v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.41 14.32a7.2 7.2 0 0 1 0-4.64V6.59H1.41a12 12 0 0 0 0 10.82l4-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.41 6.59l4 3.09A7.16 7.16 0 0 1 12 4.77Z"
      />
    </svg>
  )
}

export function GoogleSignInButton({ onCredential, busy }: GoogleSignInButtonProps) {
  const buttonRef = useRef<HTMLDivElement>(null)
  const callbackRef = useRef(onCredential)
  const [loadError, setLoadError] = useState('')
  const [configNotice, setConfigNotice] = useState(false)
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID

  useEffect(() => {
    callbackRef.current = onCredential
  }, [onCredential])

  useEffect(() => {
    let active = true
    if (!clientId) return () => { active = false }

    void loadGoogleIdentity()
      .then((google) => {
        if (!active || !buttonRef.current) return
        google.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) => {
            if (active) callbackRef.current(credential)
          },
        })
        google.accounts.id.renderButton(buttonRef.current, {
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          width: 320,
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

  return (
    <div aria-busy={busy}>
      {clientId && !loadError ? (
        <div className={busy ? 'pointer-events-none opacity-60' : ''} ref={buttonRef} />
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfigNotice(true)}
          className="flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-neutral-300 bg-white px-4 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-400 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <GoogleLogo />
          <span>{messages.googleLoginButton}</span>
        </button>
      )}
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