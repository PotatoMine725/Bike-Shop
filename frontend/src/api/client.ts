import axios, { AxiosError, type AxiosResponse } from 'axios'

import { clearAccessToken, getAccessToken } from '@/features/auth/session'
import { clearStoredChatSession } from '@/features/chat/session'
import { messages } from '@/lib/messages'

interface BackendErrorPayload {
  code?: unknown
  message?: unknown
  detail?: unknown
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly isNetworkError = false,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 15_000,
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use((config) => {
  const token = getAccessToken()
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

function extractBearerToken(headerValue: unknown): string | null {
  if (typeof headerValue !== 'string') return null
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim())
  return match ? match[1] : null
}

function extractErrorPayload(data: unknown): { code: string; message: string } | null {
  if (!data || typeof data !== 'object') return null
  const payload = data as BackendErrorPayload
  const code = typeof payload.code === 'string' ? payload.code : 'api_error'
  if (typeof payload.message === 'string' && payload.message.trim().length > 0) {
    return { code, message: payload.message }
  }
  if (typeof payload.detail === 'string' && payload.detail.trim().length > 0) {
    return { code, message: payload.detail }
  }
  return null
}

apiClient.interceptors.response.use(
  (response: AxiosResponse) => response,
  (error: unknown) => {
    if (error instanceof ApiError) {
      return Promise.reject(error)
    }

    if (axios.isAxiosError(error)) {
      const axiosError = error as AxiosError
      if (!axiosError.response) {
        return Promise.reject(new ApiError(messages.networkError, 0, 'network_error', true))
      }

      const { status, data } = axiosError.response
      if (status === 401) {
        const sentToken = extractBearerToken(axiosError.config?.headers?.Authorization)
        const currentToken = getAccessToken()
        if (sentToken && currentToken && sentToken === currentToken) {
          clearAccessToken()
          clearStoredChatSession()
        }
      }

      const parsed = extractErrorPayload(data)
      if (parsed) {
        return Promise.reject(new ApiError(parsed.message, status, parsed.code, false))
      }

      const fallbackMessage = status === 401 ? messages.sessionExpired : messages.unexpectedError
      return Promise.reject(new ApiError(fallbackMessage, status, `http_${status}`, false))
    }

    const message = error instanceof Error ? error.message : messages.unexpectedError
    return Promise.reject(new ApiError(message, 0, 'unknown_error', false))
  },
)
