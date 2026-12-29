import { parseSSE } from './sse'
import { streamOf } from './testUtils'
import type { ChatEvent } from './types'

async function collect(body: ReadableStream<Uint8Array>): Promise<ChatEvent[]> {
  const out: ChatEvent[] = []
  for await (const e of parseSSE(body)) out.push(e)
  return out
}

const token = (text: string) => `event: token\ndata: ${JSON.stringify({ text })}\n\n`

describe('parseSSE', () => {
  it('parses_events_split_across_chunks', async () => {
    const raw = token('Xin chào')
    const events = await collect(streamOf([raw.slice(0, 9), raw.slice(9, 20), raw.slice(20)]))
    expect(events).toEqual([{ event: 'token', data: { text: 'Xin chào' } }])
  })

  it('parses_multiple_events_in_one_chunk', async () => {
    const raw =
      'event: tool\ndata: {"name":"search_products"}\n\n' +
      token('a') +
      token('b') +
      'event: done\ndata: {"message_id":7}\n\n'
    const events = await collect(streamOf([raw]))
    expect(events.map((e) => e.event)).toEqual(['tool', 'token', 'token', 'done'])
    expect(events[3]).toEqual({ event: 'done', data: { message_id: 7 } })
  })

  it('handles_multibyte_char_split_between_chunks', async () => {
    const bytes = new TextEncoder().encode(token('Xe đạp địa hình ề'))
    const cut = new TextEncoder().encode('event: token\ndata: {"text":"Xe đạp địa hình ').length + 1 // inside the 3-byte "ề"
    const idx = new TextDecoder().decode(bytes.slice(0, cut)).includes('�')
    expect(idx).toBe(true) // sanity: the cut really splits a character
    const events = await collect(streamOf([bytes.slice(0, cut), bytes.slice(cut)]))
    expect(events).toEqual([{ event: 'token', data: { text: 'Xe đạp địa hình ề' } }])
  })

  it('ignores_comment_lines', async () => {
    const raw = ': keepalive\n\n' + token('x') + ': ping\nevent: done\ndata: {"message_id":1}\n\n'
    const events = await collect(streamOf([raw]))
    expect(events.map((e) => e.event)).toEqual(['token', 'done'])
  })

  it('accepts_crlf_and_drops_incomplete_trailing_block', async () => {
    const raw = 'event: token\r\ndata: {"text":"a"}\r\n\r\nevent: token\ndata: {"te'
    const events = await collect(streamOf([raw]))
    expect(events).toEqual([{ event: 'token', data: { text: 'a' } }])
  })

  it('skips_blocks_with_bad_json_or_unknown_event', async () => {
    const raw = 'event: token\ndata: not-json\n\nevent: weird\ndata: {}\n\n' + token('ok')
    const events = await collect(streamOf([raw]))
    expect(events).toEqual([{ event: 'token', data: { text: 'ok' } }])
  })
})
