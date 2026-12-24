import { lazy, Suspense, useEffect, useRef } from 'react'

import { messages } from '@/lib/messages'

import { useChat } from './useChat'

// The panel (markdown renderer etc.) loads only once the visitor opens chat (CHAT-100).
const ChatPanel = lazy(() => import('./ChatPanel').then((m) => ({ default: m.ChatPanel })))

/** Floating chat bubble + panel (CHAT-100..111). Only the panel is code-split; the bubble is light. */
export default function ChatWidget() {
  const chat = useChat()
  const bubbleRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const { open, setOpen } = chat

  useEffect(() => {
    if (!open && wasOpen.current) bubbleRef.current?.focus()
    wasOpen.current = open
  }, [open])

  return (
    <>
      {!open && (
        <button
          ref={bubbleRef}
          type="button"
          aria-label="Mở trợ lý chat"
          onClick={() => setOpen(true)}
          className="fixed bottom-4 right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-2xl text-white shadow-lg hover:bg-blue-700"
        >
          <span aria-hidden="true">💬</span>
        </button>
      )}
      {open && (
        <Suspense
          fallback={
            <button
              type="button"
              aria-disabled="true"
              autoFocus
              className="fixed bottom-4 right-4 z-50 rounded-full bg-blue-600 px-4 py-3 text-sm text-white shadow-lg"
            >
              {messages.chatLoading}
            </button>
          }
        >
          <ChatPanel chat={chat} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}
