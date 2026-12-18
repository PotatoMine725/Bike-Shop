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

export function GoogleSignInButton({ onCredential, busy }: GoogleSignInButtonProps) {
  const buttonRef = useRef<HTMLDivElement>(null)
  const callbackRef = useRef(onCredential)
  const [loadError, setLoadError] = useState('')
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
      <div className={busy ? 'pointer-events-none opacity-60' : ''} ref={buttonRef} />
      {(!clientId || loadError) && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {loadError || messages.googleLoginNotConfigured}
        </p>
      )}
    </div>
  )
}