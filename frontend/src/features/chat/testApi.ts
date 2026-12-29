import type { ChatEvent } from './types'

/** Test helpers for faking `sendMessage`. */
export async function* fromEvents(list: ChatEvent[]): AsyncGenerator<ChatEvent> {
  for (const e of list) yield e
}

export function controlled() {
  const queue: Array<ChatEvent | null> = []
  let wake: (() => void) | null = null
  const push = (e: ChatEvent | null) => {
    queue.push(e)
    wake?.()
  }
  async function* gen(): AsyncGenerator<ChatEvent> {
    for (;;) {
      while (queue.length === 0) await new Promise<void>((r) => (wake = r))
      const next = queue.shift()!
      if (next === null) return
      yield next
    }
  }
  return { gen: gen(), push, end: () => push(null) }
}
