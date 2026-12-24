import { create } from 'zustand'

import type { AuthUser } from '@/features/auth/api'
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
  subscribeToAuthChanges,
} from '@/features/auth/session'

interface AuthState {
  accessToken: string | null
  user: AuthUser | null
  setSession: (accessToken: string, user?: AuthUser | null) => void
  setUser: (user: AuthUser | null) => void
  clearSession: () => void
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: getAccessToken(),
  user: null,
  setSession: (accessToken, user = null) => {
    setAccessToken(accessToken)
    set({ accessToken, user })
  },
  setUser: (user) => set({ user }),
  clearSession: () => {
    clearAccessToken()
    set({ accessToken: null, user: null })
  },
}))

subscribeToAuthChanges(() => {
  const token = getAccessToken()
  useAuthStore.setState((state) => ({
    accessToken: token,
    user: token ? state.user : null,
  }))
})
