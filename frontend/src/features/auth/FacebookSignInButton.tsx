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

export function FacebookSignInButton({
  onAccessToken,
  busy,
}: FacebookSignInButtonProps) {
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

  return (
    <div>
      <button
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded bg-[#1877F2] px-4 font-semibold text-white hover:bg-[#166FE5] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={busy || loading}
        onClick={() => void handleClick()}
        type="button"
      >
        {loading ? messages.facebookLoginLoading : messages.facebookLogin}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
