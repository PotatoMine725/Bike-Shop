import type { AxiosAdapter, AxiosError, InternalAxiosRequestConfig } from 'axios'

import { ApiError, apiClient } from '@/api/client'
import { clearAccessToken, getAccessToken, setAccessToken } from '@/features/auth/session'
import { SESSION_KEY } from '@/features/chat/session'
import { messages } from '@/lib/messages'

const originalAdapter = apiClient.defaults.adapter

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
  clearAccessToken()
  localStorage.removeItem(SESSION_KEY)
})

function makeAxiosError(
  config: InternalAxiosRequestConfig,
  status?: number,
  data?: unknown,
): AxiosError {
  const error = new Error(
    status ? `Request failed with status ${status}` : 'Network Error',
  ) as AxiosError
  error.isAxiosError = true
  error.config = config
  if (status !== undefined) {
    error.response = {
      status,
      statusText: '',
      headers: {},
      config,
      data,
    }
  }
  return error
}

test('attaches Authorization Bearer header when access token is present', async () => {
  setAccessToken('jwt-token-123')
  let capturedAuthHeader: unknown

  const adapter: AxiosAdapter = async (config) => {
    capturedAuthHeader = config.headers.Authorization
    return {
      data: { ok: true },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }
  }
  apiClient.defaults.adapter = adapter

  const response = await apiClient.get<{ ok: boolean }>('/products')
  expect(response.data).toEqual({ ok: true })
  expect(capturedAuthHeader).toBe('Bearer jwt-token-123')
})

test('normalizes backend { code, message } errors into ApiError', async () => {
  const adapter: AxiosAdapter = async (config) => {
    throw makeAxiosError(config, 409, {
      code: 'insufficient_stock',
      message: 'Không đủ tồn kho',
    })
  }
  apiClient.defaults.adapter = adapter

  await expect(apiClient.post('/cart/items', { variant_id: 1, quantity: 5 })).rejects.toMatchObject(
    {
      name: 'ApiError',
      status: 409,
      code: 'insufficient_stock',
      message: 'Không đủ tồn kho',
      isNetworkError: false,
    },
  )
})

test('clears session on 401 when the failed request used the current token', async () => {
  setAccessToken('expired-jwt')
  localStorage.setItem(SESSION_KEY, 'chat-session-1')

  const adapter: AxiosAdapter = async (config) => {
    throw makeAxiosError(config, 401, { detail: 'Token expired' })
  }
  apiClient.defaults.adapter = adapter

  await expect(apiClient.get('/cart')).rejects.toBeInstanceOf(ApiError)
  expect(getAccessToken()).toBeNull()
  expect(localStorage.getItem(SESSION_KEY)).toBeNull()
})

test('does not clear session on 401 when unauthenticated or when token already rotated', async () => {
  localStorage.setItem(SESSION_KEY, 'guest-chat-session')

  const unauthAdapter: AxiosAdapter = async (config) => {
    throw makeAxiosError(config, 401, { detail: 'Invalid credentials' })
  }
  apiClient.defaults.adapter = unauthAdapter

  await expect(apiClient.post('/auth/login', {})).rejects.toBeInstanceOf(ApiError)
  expect(localStorage.getItem(SESSION_KEY)).toBe('guest-chat-session')

  setAccessToken('old-jwt')
  const staleAdapter: AxiosAdapter = async (config) => {
    setAccessToken('fresh-jwt')
    throw makeAxiosError(config, 401, { detail: 'Token expired' })
  }
  apiClient.defaults.adapter = staleAdapter

  await expect(apiClient.get('/cart')).rejects.toBeInstanceOf(ApiError)
  expect(getAccessToken()).toBe('fresh-jwt')
  expect(localStorage.getItem(SESSION_KEY)).toBe('guest-chat-session')
})

test('normalizes network errors with status 0 and isNetworkError true', async () => {
  const adapter: AxiosAdapter = async (config) => {
    throw makeAxiosError(config)
  }
  apiClient.defaults.adapter = adapter

  await expect(apiClient.get('/products')).rejects.toMatchObject({
    name: 'ApiError',
    status: 0,
    code: 'network_error',
    message: messages.networkError,
    isNetworkError: true,
  })
})
