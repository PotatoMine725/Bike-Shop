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
          className="fixed right-4 bottom-[calc(1rem+var(--mobile-fab-offset,0px))] z-50 flex h-12 w-12 items-center justify-center rounded-full bg-orange-500 text-white shadow-lg shadow-orange-500/30 transition-[transform,bottom] duration-200 hover:scale-105 hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:h-14 sm:w-14 lg:bottom-4"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="h-6 w-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        </button>
      )}
      {open && (
        <Suspense
          fallback={
            <button
              type="button"
              aria-disabled="true"
              autoFocus
              className="fixed bottom-4 right-4 z-50 rounded-full bg-orange-500 px-4 py-3 text-sm font-semibold text-white shadow-lg"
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
