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
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="chat-backdrop-enter fixed inset-0 z-40 bg-black/45 backdrop-blur-xs sm:hidden"
        />
      )}
      <div className={`chat-fab-shell${open ? ' is-open' : ''}`}>
        <button
          ref={bubbleRef}
          type="button"
          aria-label="Mở trợ lý chat"
          aria-expanded={open}
          aria-hidden={open}
          tabIndex={open ? -1 : 0}
          onClick={() => setOpen(true)}
          className="chat-fab-trigger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
        >
          <svg aria-hidden="true" viewBox="0 0 26 26" className="h-6 w-6 sm:h-[26px] sm:w-[26px]">
            <path
              fill="currentColor"
              d="M13 3.5c5.8 0 10.5 3.9 10.5 8.8s-4.7 8.8-10.5 8.8c-1.2 0-2.4-.2-3.5-.5L4.6 22.4l1.3-4.3C4 16.5 2.5 14.5 2.5 12.3 2.5 7.4 7.2 3.5 13 3.5z"
            />
            <circle cx="8.6" cy="12.4" r="1.4" fill="var(--chat-dot, #f97316)" />
            <circle cx="13" cy="12.4" r="1.4" fill="var(--chat-dot, #f97316)" />
            <circle cx="17.4" cy="12.4" r="1.4" fill="var(--chat-dot, #f97316)" />
          </svg>
        </button>

        {open && (
          <Suspense
            fallback={
              <button
                type="button"
                aria-disabled="true"
                autoFocus
                className="flex h-full w-full items-center justify-center bg-white text-sm font-semibold text-neutral-600"
              >
                {messages.chatLoading}
              </button>
            }
          >
            <ChatPanel chat={chat} onClose={() => setOpen(false)} />
          </Suspense>
        )}
      </div>
    </>
  )
}
