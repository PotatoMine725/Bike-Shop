import { useEffect, useRef, useState } from 'react'

import { messages } from '@/lib/messages'

interface FacebookLoginResponse {
  authResponse?: {
    accessToken: string
  }
}

interface FacebookApi {
  init(options: { appId: string; version: string }): void
  login(
    callback: (response: FacebookLoginResponse) => void,
    options: { scope: string },
  ): void
}

declare global {
  interface Window {
    FB?: FacebookApi
    fbAsyncInit?: () => void
  }
}

interface FacebookSignInButtonProps {
  onAccessToken: (accessToken: string) => void
  busy: boolean
}

let facebookSdkPromise: Promise<FacebookApi> | undefined

function loadFacebookSdk(appId: string): Promise<FacebookApi> {
  if (window.FB) return Promise.resolve(window.FB)
  if (facebookSdkPromise) return facebookSdkPromise

  facebookSdkPromise = new Promise<FacebookApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.id = 'facebook-jssdk'
    script.src = 'https://connect.facebook.net/en_US/sdk.js'
    script.async = true
    script.defer = true
    window.fbAsyncInit = () => {
      if (!window.FB) {
        reject(new Error(messages.facebookLoginUnavailable))
        return
      }
      window.FB.init({ appId, version: 'v22.0' })
      resolve(window.FB)
    }
    script.onerror = () => reject(new Error(messages.facebookLoginConnectionError))
    document.head.append(script)
  }).catch((error: unknown) => {
    facebookSdkPromise = undefined
    document.getElementById('facebook-jssdk')?.remove()
    throw error
  })

  return facebookSdkPromise
}

export function FacebookSignInButton({ onAccessToken, busy }: FacebookSignInButtonProps) {
  const callbackRef = useRef(onAccessToken)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const appId = import.meta.env.VITE_FACEBOOK_APP_ID

  useEffect(() => {
    callbackRef.current = onAccessToken
  }, [onAccessToken])

  async function handleClick() {
    if (!appId) {
      setError(messages.facebookLoginNotConfigured)
      return
    }

    setLoading(true)
    setError('')
    try {
      const facebook = await loadFacebookSdk(appId)
      facebook.login(
        ({ authResponse }) => {
          setLoading(false)
          if (!authResponse?.accessToken) {
            setError(messages.facebookLoginCancelled)
            return
          }
          callbackRef.current(authResponse.accessToken)
        },
        { scope: 'public_profile' },
      )
    } catch (reason) {
      setLoading(false)
      setError(reason instanceof Error ? reason.message : messages.facebookLoginUnavailable)
    }
  }

  const isBusy = busy || loading

  return (
    <div aria-busy={isBusy}>
      <button
        className={`oauth-pill flex h-11 w-full items-center justify-center gap-2.5 rounded-full bg-[#1877F2] px-4 text-sm font-semibold text-white hover:bg-[#166FE5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1877F2] disabled:cursor-default disabled:opacity-90 ${
          isBusy ? 'is-busy' : ''
        }`}
        disabled={isBusy}
        onClick={() => void handleClick()}
        type="button"
      >
        <span className="oauth-ic" aria-hidden="true">
          <svg className="oauth-logo fill-current" viewBox="0 0 24 24">
            <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.514c-1.491 0-1.956.93-1.956 1.886v2.268h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z" />
          </svg>
          <svg className="oauth-arc" viewBox="0 0 20 20">
            <g>
              <circle cx="10" cy="10" r="8" stroke="#FFFFFF" strokeDashoffset="0" />
              <circle cx="10" cy="10" r="8" stroke="rgba(255,255,255,0.55)" strokeDashoffset="-25.13" />
            </g>
          </svg>
          <svg className="oauth-ck" viewBox="0 0 20 20">
            <path stroke="#FFFFFF" d="M4.8 10.4l3.4 3.4 7-7.4" />
          </svg>
        </span>

        <span className="oauth-lb">
          <span className="s0">{messages.facebookLogin}</span>
          <span className="s1" aria-hidden="true">
            {messages.facebookLoginLoading}
          </span>
          <span className="s2" aria-hidden="true">
            {messages.oauthSignedIn}
          </span>
        </span>
      </button>

      <div className="mt-1.5 min-h-4">
        {error && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
