import type { ChatCard, ChatEvent, ChatMessage } from './types'

const store = new Map<string, ChatMessage[]>()
let nextId = 1

const CARDS: ChatCard[] = [
  {
    product_id: 1,
    name: 'Xe đạp địa hình Aster 29',
    price: 12500000,
    image_url: null,
    url: '/products/1',
    in_stock: true,
  },
  {
    product_id: 2,
    name: 'Xe đạp touring Borea',
    price: 9800000,
    image_url: null,
    url: '/products/2',
    in_stock: false,
  },
]

export async function mockCreateSession(): Promise<{ id: string; created_at: string }> {
  const id = crypto.randomUUID()
  store.set(id, [])
  return { id, created_at: new Date().toISOString() }
}

export async function mockGetSession(
  id: string,
): Promise<{ id: string; messages: ChatMessage[] } | null> {
  const messages = store.get(id)
  return messages ? { id, messages } : null
}

const sleep = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve())

/** Fake stream shaped like spec 10.3: tool, a few tokens, cards, done. */
export async function* mockSendMessage(
  id: string,
  content: string,
  opts: { signal?: AbortSignal; delayMs?: number } = {},
): AsyncGenerator<ChatEvent> {
  const delay = opts.delayMs ?? 250
  const history = store.get(id) ?? []
  store.set(id, history)
  const now = () => new Date().toISOString()
  history.push({ id: nextId++, role: 'user', content, cards: [], created_at: now() })

  yield { event: 'tool', data: { name: 'search_products' } }
  await sleep(delay)
  const parts = ['Mình gợi ý ', 'vài mẫu ', '**phù hợp** ', 'với bạn nhé:']
  let text = ''
  for (const part of parts) {
    if (opts.signal?.aborted) return
    text += part
    yield { event: 'token', data: { text: part } }
    await sleep(delay / 2)
  }
  yield { event: 'cards', data: { items: CARDS } }
  const messageId = nextId++
  history.push({ id: messageId, role: 'assistant', content: text, cards: CARDS, created_at: now() })
  yield { event: 'done', data: { message_id: messageId } }
}
