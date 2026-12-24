import { getAccessToken } from './auth'
import { mockCreateSession, mockGetSession, mockSendMessage } from './mock'
import { parseSSE } from './sse'
import type { ChatEvent, ChatMessage } from './types'

const BASE = '/api/chat'

export class ChatApiError extends Error {
  status: number
  code: string
  retryAfter?: number

  constructor(status: number, code: string, message: string, retryAfter?: number) {
    super(message)
    this.name = 'ChatApiError'
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

const isMock = () => import.meta.env.VITE_CHAT_MOCK === 'true'

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = { ...extra }
  const token = getAccessToken()
  if (token) h.Authorization = `Bearer ${token}`
  return h
}

async function toError(res: Response): Promise<ChatApiError> {
  let code = 'http_error'
  let message = `HTTP ${res.status}`
  try {
    const body = await res.json()
    if (typeof body?.code === 'string') code = body.code
    if (typeof body?.message === 'string') message = body.message
  } catch {
    // non-JSON body (e.g. a proxy error page): keep the generic code
  }
  const ra = Number(res.headers.get('Retry-After'))
  return new ChatApiError(res.status, code, message, Number.isFinite(ra) && ra > 0 ? ra : undefined)
}

export async function createSession(signal?: AbortSignal): Promise<{ id: string }> {
  if (isMock()) return mockCreateSession()
  const res = await fetch(`${BASE}/sessions`, { method: 'POST', headers: headers(), signal })
  if (!res.ok) throw await toError(res)
  return res.json()
}

export async function getSession(
  id: string,
  signal?: AbortSignal,
): Promise<{ id: string; messages: ChatMessage[] } | null> {
  if (isMock()) return mockGetSession(id)
  const res = await fetch(`${BASE}/sessions/${encodeURIComponent(id)}`, { headers: headers(), signal })
  if (res.status === 404) return null
  if (!res.ok) throw await toError(res)
  return res.json()
}

export async function* sendMessage(
  id: string,
  content: string,
  opts: { idempotencyKey: string; signal?: AbortSignal; mockDelayMs?: number },
): AsyncGenerator<ChatEvent> {
  if (isMock()) {
    yield* mockSendMessage(id, content, { signal: opts.signal, delayMs: opts.mockDelayMs })
    return
  }
  const res = await fetch(`${BASE}/sessions/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    headers: headers({
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      'Idempotency-Key': opts.idempotencyKey,
    }),
    body: JSON.stringify({ content }),
    signal: opts.signal,
  })
  if (!res.ok) throw await toError(res)
  if (!res.body) throw new ChatApiError(res.status, 'http_error', 'Phản hồi không có nội dung.')
  yield* parseSSE(res.body)
}
