import { clearAccessToken, getAccessToken, setAccessToken } from '@/features/auth/session'
import { useAuthStore } from '@/stores/authStore'

afterEach(() => {
  useAuthStore.getState().clearSession()
  clearAccessToken()
})

test('stores session and syncs with auth session helpers', () => {
  useAuthStore.getState().setSession('jwt-abc', {
    id: 'u-1',
    username: 'rider',
    first_name: 'Minh',
    last_name: 'Nguyen',
  })

  expect(useAuthStore.getState().accessToken).toBe('jwt-abc')
  expect(useAuthStore.getState().user?.username).toBe('rider')
  expect(getAccessToken()).toBe('jwt-abc')

  useAuthStore.getState().clearSession()
  expect(useAuthStore.getState().accessToken).toBeNull()
  expect(useAuthStore.getState().user).toBeNull()
  expect(getAccessToken()).toBeNull()
})

test('syncs authStore when token changes externally via session.ts', () => {
  setAccessToken('external-jwt')
  expect(useAuthStore.getState().accessToken).toBe('external-jwt')

  clearAccessToken()
  expect(useAuthStore.getState().accessToken).toBeNull()
  expect(useAuthStore.getState().user).toBeNull()
})
