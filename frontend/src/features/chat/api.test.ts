import { ChatApiError, createSession, getSession, sendMessage } from './api'
import * as auth from './auth'
import { streamOf } from './testUtils'
import type { ChatEvent } from './types'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(auth, 'getAccessToken').mockReturnValue('tok123')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const sseResponse = (raw: string) =>
  new Response(streamOf([raw]), { status: 200, headers: { 'Content-Type': 'text/event-stream' } })

describe('chat api', () => {
  it('sendMessage_sends_idempotency_key_and_auth_header', async () => {
    fetchMock.mockResolvedValue(
      sseResponse('event: token\ndata: {"text":"hi"}\n\nevent: done\ndata: {"message_id":3}\n\n'),
    )
    const events: ChatEvent[] = []
    for await (const e of sendMessage('abc', 'xin chào', { idempotencyKey: 'key-1' }))
      events.push(e)

    expect(events.map((e) => e.event)).toEqual(['token', 'done'])
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/chat/sessions/abc/messages')
    expect(init.method).toBe('POST')
    expect(init.headers['Idempotency-Key']).toBe('key-1')
    expect(init.headers.Authorization).toBe('Bearer tok123')
    expect(JSON.parse(init.body)).toEqual({ content: 'xin chào' })
  })

  it('omits_auth_header_for_guests', async () => {
    vi.spyOn(auth, 'getAccessToken').mockReturnValue(null)
    fetchMock.mockResolvedValue(new Response('{"id":"s1","created_at":"x"}', { status: 201 }))
    await createSession()
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined()
  })

  it('429_throws_ChatApiError_with_retryAfter', async () => {
    fetchMock.mockResolvedValue(
      new Response('{"code":"rate_limited","message":"Chậm thôi"}', {
        status: 429,
        headers: { 'Retry-After': '17' },
      }),
    )
    const run = async () => {
      for await (const e of sendMessage('abc', 'x', { idempotencyKey: 'k' })) void e
    }
    await expect(run()).rejects.toMatchObject({ status: 429, code: 'rate_limited', retryAfter: 17 })
    await expect(run()).rejects.toBeInstanceOf(ChatApiError)
  })

  it('409_and_non_json_errors_are_wrapped', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{"code":"session_busy","message":"bận"}', { status: 409 }),
    )
    fetchMock.mockResolvedValueOnce(new Response('<html>bad gateway</html>', { status: 502 }))
    const run = async () => {
      for await (const e of sendMessage('abc', 'x', { idempotencyKey: 'k' })) void e
    }
    await expect(run()).rejects.toMatchObject({ status: 409, code: 'session_busy' })
    await expect(run()).rejects.toMatchObject({ status: 502, code: 'http_error' })
  })

  it('getSession_404_returns_null', async () => {
    fetchMock.mockResolvedValue(
      new Response('{"code":"session_not_found","message":"x"}', { status: 404 }),
    )
    expect(await getSession('nope')).toBeNull()
  })

  it('getSession_returns_messages', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        '{"id":"s1","messages":[{"id":1,"role":"user","content":"a","cards":[],"created_at":"t"}]}',
      ),
    )
    const s = await getSession('s1')
    expect(s?.messages).toHaveLength(1)
  })

  it('uses_mock_when_VITE_CHAT_MOCK_is_true', async () => {
    vi.stubEnv('VITE_CHAT_MOCK', 'true')
    const { id } = await createSession()
    const events: ChatEvent[] = []
    for await (const e of sendMessage(id, 'xe đạp', { idempotencyKey: 'k', mockDelayMs: 0 }))
      events.push(e)
    vi.unstubAllEnvs()
    expect(fetchMock).not.toHaveBeenCalled()
    const names = events.map((e) => e.event)
    expect(names[0]).toBe('tool')
    expect(names).toContain('token')
    expect(names.indexOf('cards')).toBeLessThan(names.indexOf('done'))
    expect(names.at(-1)).toBe('done')
  })
})
