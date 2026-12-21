import { useCallback, useEffect, useRef, useState } from 'react'

import { messages as uiMessages } from '@/lib/messages'

import { ChatApiError, createSession, getSession, sendMessage } from './api'
import { clearStoredChatSession, storedSessionId, storeSessionId } from './session'
import { TOOL_LABELS, type ChatMessage } from './types'

export type UiMessage = ChatMessage & { pending?: boolean }
export type ChatStatus = 'idle' | 'streaming' | 'error'
export interface ChatError {
  code: string
  message: string
  retryAfter?: number
}

/** Session setup (restore or create) must not hang the composer forever. */
const SESSION_TIMEOUT_MS = 10_000

const DEFAULT_ERROR = 'Trợ lý đang bận, bạn thử lại sau ít phút nhé.'
const ERROR_COPY: Record<string, string> = {
  rate_limited: 'Bạn nhắn hơi nhanh, đợi một chút rồi gửi lại nhé.',
  session_busy: 'Mình đang trả lời, bạn đợi chút nhé',
  validation_error: 'Tin nhắn không hợp lệ (tối đa 500 ký tự).',
  network_error: 'Không kết nối được tới trợ lý. Bạn kiểm tra mạng rồi thử lại nhé.',
  session_timeout: uiMessages.chatSessionTimeout,
  session_not_found: 'Phiên chat đã hết hạn, bạn bấm thử lại để mở phiên mới nhé.',
}
const copyFor = (code: string) => ERROR_COPY[code] ?? DEFAULT_ERROR

interface Turn {
  text: string
  key: string
}

export function useChat() {
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [status, setStatus] = useState<ChatStatus>('idle')
  const [toolLabel, setToolLabel] = useState<string | null>(null)
  const [error, setError] = useState<ChatError | null>(null)
  const [open, setOpen] = useState(false)
  const [lockSeconds, setLockSeconds] = useState(0)

  const sessionRef = useRef<Promise<string> | null>(null)
  const lastTurn = useRef<Turn | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const busy = useRef(false)
  const mounted = useRef(true)
  const setupAbortRef = useRef<AbortController | null>(null)

  /** Resolve the session id: restore the stored one (CHAT-107) or create a new one. */
  const ensureSession = useCallback((): Promise<string> => {
    if (!sessionRef.current) {
      const ac = new AbortController()
      setupAbortRef.current = ac
      let timer: ReturnType<typeof setTimeout> | undefined
      let timedOut = false
      const timeoutError = () => new ChatApiError(0, 'session_timeout', 'timeout')
      const setup = (async () => {
        const stored = storedSessionId()
        if (stored) {
          const existing = await getSession(stored, ac.signal)
          if (timedOut) throw timeoutError()
          if (existing) {
            setMessages((prev) => (prev.length ? prev : existing.messages))
            return stored
          }
        }
        const { id } = await createSession(ac.signal)
        if (timedOut) throw timeoutError()
        if (mounted.current) storeSessionId(id) // never resurrect a session after logout
        return id
      })()
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true
          ac.abort()
          reject(timeoutError())
        }, SESSION_TIMEOUT_MS)
      })
      const attempt: Promise<string> = Promise.race([setup, deadline])
        .finally(() => clearTimeout(timer))
        .catch((e) => {
          // a stale attempt must not drop a newer session installed by reset()
          if (sessionRef.current === attempt) sessionRef.current = null
          throw e
        })
      sessionRef.current = attempt
    }
    return sessionRef.current
  }, [])

  /** Setup started by opening the panel: only a timeout is shown now, other errors resurface on send. */
  const warmUpSession = useCallback(() => {
    ensureSession().catch((e) => {
      if (mounted.current && e instanceof ChatApiError && e.code === 'session_timeout') {
        setError({ code: e.code, message: copyFor(e.code) })
      }
    })
  }, [ensureSession])

  useEffect(() => {
    if (open) warmUpSession()
  }, [open, warmUpSession])

  useEffect(() => {
    if (lockSeconds <= 0) return
    const timer = setInterval(() => setLockSeconds((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(timer)
  }, [lockSeconds > 0]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      abortRef.current?.abort()
      setupAbortRef.current?.abort()
    }
  }, [])

  const run = useCallback(
    async (turn: Turn, addUserBubble: boolean) => {
      const ac = new AbortController()
      abortRef.current = ac
      busy.current = true
      setStatus('streaming')
      setError(null)
      setToolLabel(null)
      const now = () => new Date().toISOString()
      const assistantId = `a-${turn.key}`
      if (addUserBubble) {
        setMessages((m) => [
          ...m,
          { id: `u-${turn.key}`, role: 'user', content: turn.text, cards: [], created_at: now() },
        ])
      }
      const dropPartial = () => setMessages((m) => m.filter((x) => x.id !== assistantId))
      const fail = (err: ChatError) => {
        dropPartial() // CHAT-108: never leave a half answer on screen
        setToolLabel(null)
        setStatus('error')
        setError(err)
      }
      let started = false
      let finished = false
      try {
        const sid = await ensureSession()
        for await (const ev of sendMessage(sid, turn.text, {
          idempotencyKey: turn.key,
          signal: ac.signal,
        })) {
          if (ev.event === 'tool') {
            if (!started) setToolLabel(TOOL_LABELS[ev.data.name] ?? 'Đang xử lý…')
          } else if (ev.event === 'token') {
            setToolLabel(null)
            const text = ev.data.text
            if (!started) {
              started = true
              setMessages((m) => [
                ...m,
                {
                  id: assistantId,
                  role: 'assistant',
                  content: text,
                  cards: [],
                  created_at: now(),
                  pending: true,
                },
              ])
            } else {
              setMessages((m) =>
                m.map((x) => (x.id === assistantId ? { ...x, content: x.content + text } : x)),
              )
            }
          } else if (ev.event === 'cards') {
            setMessages((m) =>
              m.map((x) => (x.id === assistantId ? { ...x, cards: ev.data.items } : x)),
            )
          } else if (ev.event === 'done') {
            finished = true
            setMessages((m) =>
              m.map((x) =>
                x.id === assistantId ? { ...x, id: ev.data.message_id, pending: false } : x,
              ),
            )
            setToolLabel(null)
            setStatus('idle')
          } else if (ev.event === 'error') {
            finished = true
            fail({ code: ev.data.code, message: copyFor(ev.data.code) })
            break
          }
        }
        if (!finished) fail({ code: 'stream_interrupted', message: copyFor('stream_interrupted') })
      } catch (e) {
        if (ac.signal.aborted) return
        if (e instanceof ChatApiError) {
          if (e.code === 'session_not_found') {
            sessionRef.current = null
            clearStoredChatSession()
          }
          if (e.status === 429) setLockSeconds(e.retryAfter ?? 5)
          fail({ code: e.code, message: copyFor(e.code), retryAfter: e.retryAfter })
        } else {
          fail({ code: 'network_error', message: copyFor('network_error') })
        }
      } finally {
        busy.current = false
      }
    },
    [ensureSession],
  )

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim()
      if (!text || busy.current || lockSeconds > 0) return
      const turn = { text, key: crypto.randomUUID() }
      lastTurn.current = turn
      await run(turn, true)
    },
    [run, lockSeconds],
  )

  /** Re-send the last user message with the SAME Idempotency-Key (CHAT-095/108). */
  const retry = useCallback(async () => {
    if (busy.current || lockSeconds > 0) return
    const turn = lastTurn.current
    if (!turn) {
      // nothing was sent yet: the failure was the session setup itself, so set it up again
      setError(null)
      warmUpSession()
      return
    }
    await run(turn, false)
  }, [run, lockSeconds, warmUpSession])

  const reset = useCallback(() => {
    abortRef.current?.abort()
    setupAbortRef.current?.abort()
    busy.current = false
    sessionRef.current = null
    lastTurn.current = null
    clearStoredChatSession()
    setMessages([])
    setStatus('idle')
    setToolLabel(null)
    setError(null)
    setLockSeconds(0)
  }, [])

  return { messages, status, toolLabel, error, send, retry, open, setOpen, reset, lockSeconds }
}
