import type { ChatEvent } from './types'

const KNOWN = new Set(['token', 'tool', 'cards', 'done', 'error'])

function parseBlock(block: string): ChatEvent | null {
  let name = 'message'
  const data: string[] = []
  for (const line of block.split('\n')) {
    if (line === '' || line.startsWith(':')) continue
    const sep = line.indexOf(':')
    const field = sep === -1 ? line : line.slice(0, sep)
    let value = sep === -1 ? '' : line.slice(sep + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'event') name = value
    else if (field === 'data') data.push(value)
  }
  if (!KNOWN.has(name) || data.length === 0) return null
  try {
    return { event: name, data: JSON.parse(data.join('\n')) } as ChatEvent
  } catch {
    return null
  }
}

/** Parse a `text/event-stream` body into typed events. A trailing block without its
 * terminating blank line is dropped (the stream was cut). */
export async function* parseSSE(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      // A lone trailing "\r" may be the first half of "\r\n": keep it for the next chunk.
      const held = buffer.endsWith('\r') ? '\r' : ''
      buffer = buffer.slice(0, buffer.length - held.length).replace(/\r\n?/g, '\n') + held
      let end: number
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const event = parseBlock(block)
        if (event) yield event
      }
    }
  } finally {
    reader.releaseLock()
  }
}
