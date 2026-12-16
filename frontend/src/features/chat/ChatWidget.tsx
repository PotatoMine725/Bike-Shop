import { useEffect, useRef } from 'react'

import { ChatPanel } from './ChatPanel'
import { useChat } from './useChat'

/** Floating chat bubble + panel (CHAT-100..111). Default export so it can be lazy-loaded. */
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
      {open && <ChatPanel chat={chat} onClose={() => setOpen(false)} />}
    </>
  )
}
