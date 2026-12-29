import { act, renderHook, waitFor } from '@testing-library/react'

import * as api from './api'
import { controlled, fromEvents } from './testApi'
import type { ChatEvent, ChatMessage } from './types'
import { useChat } from './useChat'

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')
  return { ...actual, createSession: vi.fn(), getSession: vi.fn(), sendMessage: vi.fn() }
})

const mocked = vi.mocked(api)
const KEY = 'bikeshop.chat.session'

const msg = (id: number, role: ChatMessage['role'], content: string): ChatMessage => ({
  id,
  role,
  content,
  cards: [],
  created_at: '2026-12-16T00:00:00Z',
})
const token = (text: string): ChatEvent => ({ event: 'token', data: { text } })
const done: ChatEvent = { event: 'done', data: { message_id: 99 } }
const failed = (code: string): ChatEvent => ({ event: 'error', data: { code, message: 'm' } })

async function openedHook() {
  const hook = renderHook(() => useChat())
  await act(async () => hook.result.current.setOpen(true))
  await waitFor(() =>
    expect(
      mocked.createSession.mock.calls.length + mocked.getSession.mock.calls.length,
    ).toBeGreaterThan(0),
  )
  return hook
}

beforeEach(() => {
  localStorage.clear()
  vi.resetAllMocks()
  mocked.createSession.mockResolvedValue({ id: 'new' })
  mocked.getSession.mockResolvedValue(null)
})

describe('useChat', () => {
  it('restores_history_from_stored_session', async () => {
    localStorage.setItem(KEY, 's1')
    mocked.getSession.mockResolvedValue({
      id: 's1',
      messages: [msg(1, 'user', 'chào'), msg(2, 'assistant', 'xin chào')],
    })
    const { result } = renderHook(() => useChat())
    await act(async () => result.current.setOpen(true))
    await waitFor(() => expect(result.current.messages).toHaveLength(2))
    expect(mocked.getSession).toHaveBeenCalledWith('s1', expect.any(AbortSignal))
    expect(mocked.createSession).not.toHaveBeenCalled()
  })

  it('creates_new_session_when_stored_id_404', async () => {
    localStorage.setItem(KEY, 'gone')
    const { result } = renderHook(() => useChat())
    await act(async () => result.current.setOpen(true))
    await waitFor(() => expect(localStorage.getItem(KEY)).toBe('new'))
    expect(result.current.messages).toEqual([])
  })

  it('streams_tokens_into_one_assistant_bubble_and_finishes', async () => {
    mocked.sendMessage.mockReturnValue(
      fromEvents([token('Xin '), token('chào'), { event: 'cards', data: { items: [] } }, done]),
    )
    const { result } = await openedHook()
    await act(async () => result.current.send('hi'))
    expect(result.current.status).toBe('idle')
    expect(result.current.messages.map((m) => [m.role, m.content])).toEqual([
      ['user', 'hi'],
      ['assistant', 'Xin chào'],
    ])
    expect(result.current.messages[1].pending).toBeFalsy()
    expect(result.current.messages[1].id).toBe(99)
  })

  it('retry_reuses_same_idempotency_key', async () => {
    mocked.sendMessage
      .mockReturnValueOnce(fromEvents([failed('llm_unavailable')]))
      .mockReturnValueOnce(fromEvents([token('ok'), done]))
    const { result } = await openedHook()
    await act(async () => result.current.send('hỏi'))
    expect(result.current.status).toBe('error')
    await act(async () => result.current.retry())

    const [first, second] = mocked.sendMessage.mock.calls
    expect(second[1]).toBe(first[1])
    expect(second[2].idempotencyKey).toBe(first[2].idempotencyKey)
    expect(first[2].idempotencyKey).toMatch(/[0-9a-f-]{36}/)
    expect(result.current.status).toBe('idle')
    expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
  })

  it('a_new_message_gets_a_new_idempotency_key', async () => {
    mocked.sendMessage.mockImplementation(() => fromEvents([token('ok'), done]))
    const { result } = await openedHook()
    await act(async () => result.current.send('một'))
    await act(async () => result.current.send('hai'))
    const [a, b] = mocked.sendMessage.mock.calls
    expect(a[2].idempotencyKey).not.toBe(b[2].idempotencyKey)
  })

  it('error_after_tokens_removes_partial_bubble_and_shows_retry', async () => {
    mocked.sendMessage.mockReturnValue(
      fromEvents([token('Mình gợi'), token(' ý'), failed('stream_interrupted')]),
    )
    const { result } = await openedHook()
    await act(async () => result.current.send('hỏi'))
    expect(result.current.status).toBe('error')
    expect(result.current.error?.code).toBe('stream_interrupted')
    expect(result.current.messages.map((m) => m.role)).toEqual(['user'])
  })

  it('stream_that_ends_without_done_is_an_error', async () => {
    mocked.sendMessage.mockReturnValue(fromEvents([token('dở')]))
    const { result } = await openedHook()
    await act(async () => result.current.send('hỏi'))
    expect(result.current.status).toBe('error')
    expect(result.current.messages.map((m) => m.role)).toEqual(['user'])
  })

  it('network_failure_is_an_error_with_retry', async () => {
    mocked.sendMessage.mockImplementation(() => {
      throw new TypeError('Failed to fetch')
    })
    const { result } = await openedHook()
    await act(async () => result.current.send('hỏi'))
    expect(result.current.status).toBe('error')
    expect(result.current.error?.code).toBe('network_error')
  })

  it('tool_label_shown_until_first_token', async () => {
    const c = controlled()
    mocked.sendMessage.mockReturnValue(c.gen)
    const { result } = await openedHook()
    let sending!: Promise<void>
    act(() => {
      sending = result.current.send('xe nào')
    })
    await act(async () => c.push({ event: 'tool', data: { name: 'search_products' } }))
    await waitFor(() => expect(result.current.toolLabel).toBe('Đang tìm sản phẩm…'))
    expect(result.current.status).toBe('streaming')
    await act(async () => c.push(token('Đây')))
    await waitFor(() => expect(result.current.toolLabel).toBeNull())
    await act(async () => {
      c.push(done)
      c.end()
      await sending
    })
    expect(result.current.status).toBe('idle')
  })

  it('rate_limited_disables_send_for_retry_after_seconds', async () => {
    vi.useFakeTimers()
    try {
      mocked.sendMessage.mockImplementation(() => {
        throw new api.ChatApiError(429, 'rate_limited', 'x', 3)
      })
      const { result } = renderHook(() => useChat())
      await act(async () => result.current.setOpen(true))
      await act(async () => result.current.send('a'))
      expect(result.current.lockSeconds).toBe(3)
      expect(result.current.error?.code).toBe('rate_limited')

      await act(async () => result.current.send('b'))
      expect(mocked.sendMessage).toHaveBeenCalledTimes(1)

      act(() => {
        vi.advanceTimersByTime(3000)
      })
      expect(result.current.lockSeconds).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('busy_409_shows_message', async () => {
    mocked.sendMessage.mockImplementation(() => {
      throw new api.ChatApiError(409, 'session_busy', 'x')
    })
    const { result } = await openedHook()
    await act(async () => result.current.send('a'))
    expect(result.current.error?.message).toContain('Mình đang trả lời, bạn đợi chút nhé')
  })

  it('session_lost_mid_chat_starts_a_new_session_on_retry', async () => {
    mocked.sendMessage
      .mockImplementationOnce(() => {
        throw new api.ChatApiError(404, 'session_not_found', 'x')
      })
      .mockReturnValueOnce(fromEvents([token('ok'), done]))
    const { result } = await openedHook()
    await act(async () => result.current.send('a'))
    expect(result.current.status).toBe('error')
    mocked.createSession.mockResolvedValue({ id: 'fresh' })
    await act(async () => result.current.retry())
    expect(mocked.sendMessage.mock.calls[1][0]).toBe('fresh')
    expect(localStorage.getItem(KEY)).toBe('fresh')
  })

  it('reset_clears_messages_and_stored_session', async () => {
    mocked.sendMessage.mockReturnValue(fromEvents([token('ok'), done]))
    const { result } = await openedHook()
    await act(async () => result.current.send('a'))
    act(() => result.current.reset())
    expect(result.current.messages).toEqual([])
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(result.current.status).toBe('idle')
  })

  it('session_created_after_unmount_is_not_stored', async () => {
    let resolve!: (v: { id: string }) => void
    mocked.createSession.mockReturnValue(new Promise((r) => (resolve = r)))
    const { result, unmount } = renderHook(() => useChat())
    await act(async () => result.current.setOpen(true))
    unmount()
    await act(async () => resolve({ id: 'late' }))
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('stalled_session_setup_times_out_with_a_retryable_error', async () => {
    vi.useFakeTimers()
    try {
      mocked.createSession.mockReturnValueOnce(new Promise(() => {}))
      const { result } = renderHook(() => useChat())
      let pending!: Promise<void>
      act(() => {
        pending = result.current.send('xin chào')
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_001)
        await pending
      })
      expect(result.current.status).toBe('error')
      expect(result.current.error?.code).toBe('session_timeout')

      mocked.sendMessage.mockReturnValue(fromEvents([token('ok'), done]))
      await act(async () => result.current.retry())
      expect(result.current.status).toBe('idle')
      expect(mocked.createSession).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('timeout_aborts_the_in_flight_session_request', async () => {
    vi.useFakeTimers()
    try {
      let signal: AbortSignal | undefined
      mocked.createSession.mockImplementationOnce((s?: AbortSignal) => {
        signal = s
        return new Promise(() => {})
      })
      const { result } = renderHook(() => useChat())
      await act(async () => result.current.setOpen(true))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_001)
      })
      expect(signal?.aborted).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('timeout_while_opening_is_visible_and_retry_starts_a_new_setup', async () => {
    vi.useFakeTimers()
    try {
      mocked.createSession.mockReturnValueOnce(new Promise(() => {}))
      const { result } = renderHook(() => useChat())
      await act(async () => result.current.setOpen(true))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_001)
      })
      expect(result.current.error?.code).toBe('session_timeout')

      await act(async () => result.current.retry())
      expect(mocked.createSession).toHaveBeenCalledTimes(2)
      expect(result.current.error).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('an_old_timeout_does_not_drop_a_newer_session', async () => {
    vi.useFakeTimers()
    try {
      mocked.createSession
        .mockReturnValueOnce(new Promise(() => {})) // setup A stalls
        .mockResolvedValue({ id: 'b' })
      mocked.sendMessage.mockImplementation(() => fromEvents([token('ok'), done]))
      const { result } = renderHook(() => useChat())
      await act(async () => result.current.setOpen(true))
      act(() => result.current.reset())
      await act(async () => result.current.send('one'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_001) // A's deadline fires after B is in place
      })
      await act(async () => result.current.send('two'))
      expect(mocked.createSession).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
