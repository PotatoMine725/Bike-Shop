import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { MessageBubble } from './MessageBubble'
import type { useChat } from './useChat'

const MAX_CHARS = 500
const COUNTER_FROM = 400
const GREETING = 'Chào bạn, mình là trợ lý của shop. Bạn cần tư vấn xe, phụ kiện hay tra đơn hàng?'
const SUGGESTIONS = [
  'Xe đạp đi làm tầm 8 triệu',
  'Mình cao 1m70 nên chọn size nào?',
  'Chính sách đổi trả thế nào?',
]
const PRIVACY =
  'Hội thoại được xử lý bởi AI bên thứ ba. Đừng gửi SĐT, địa chỉ hay số thẻ trong chat.'

type Chat = ReturnType<typeof useChat>

export function ChatPanel({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const { messages, status, toolLabel, error, lockSeconds } = chat
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const streaming = status === 'streaming'
  const inputLocked = streaming || lockSeconds > 0

  useEffect(() => {
    inputRef.current?.focus()
  }, [])
  useEffect(() => {
    if (!inputLocked) inputRef.current?.focus()
  }, [inputLocked])
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' })
  }, [messages, toolLabel, error])

  const submit = () => {
    const text = value.trim()
    if (!text || inputLocked) return
    setValue('')
    void chat.send(text)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="chat-backdrop-enter fixed inset-0 z-40 bg-black/45 backdrop-blur-xs sm:hidden"
      />
      <div
        role="dialog"
        aria-label="Trợ lý Bike Shop"
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        className="chat-panel-enter fixed inset-x-3 bottom-3 z-50 flex h-[78dvh] max-h-[600px] flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:h-[560px] sm:w-[380px]"
      >
      <header className="flex items-center justify-between border-b border-white/10 bg-neutral-950 px-4 py-3.5 text-white">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-orange-500" />
          <h2 className="text-sm font-black tracking-wide uppercase">Trợ lý Bike Shop</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Cuộc trò chuyện mới"
            onClick={chat.reset}
            className="rounded-lg px-2.5 py-1 text-xs font-semibold text-neutral-300 transition-colors hover:bg-white/10 hover:text-orange-400"
          >
            Mới
          </button>
          <button
            type="button"
            aria-label="Đóng trợ lý chat"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-neutral-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>
      </header>
      <p className="border-b border-amber-200/70 bg-amber-50 px-4 py-2 text-xs text-amber-900">
        {PRIVACY}
      </p>

      <div
        role="log"
        aria-live="polite"
        className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3.5"
      >
        {messages.length === 0 && (
          <div className="flex flex-col gap-3">
            <p className="max-w-[90%] rounded-2xl rounded-bl-sm bg-neutral-100 px-3.5 py-2.5 text-sm text-neutral-900">
              {GREETING}
            </p>
            <div className="flex flex-col items-start gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={inputLocked}
                  onClick={() => void chat.send(s)}
                  className="rounded-full border border-orange-300 bg-orange-50/40 px-3.5 py-1.5 text-left text-sm font-medium text-orange-700 transition-colors hover:border-orange-500 hover:bg-orange-50 disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} />
        ))}
        {toolLabel && <p className="text-xs italic text-gray-500">{toolLabel}</p>}
        {error && (
          <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            <p>{error.message}</p>
            {lockSeconds > 0 ? (
              <p className="mt-1 text-xs">Đợi {lockSeconds} giây để gửi tiếp.</p>
            ) : (
              <button
                type="button"
                onClick={() => void chat.retry()}
                className="mt-1 rounded border border-red-300 bg-white px-2 py-0.5 text-xs font-medium hover:bg-red-100"
              >
                Thử lại
              </button>
            )}
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
        className="border-t border-gray-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            aria-label="Nhập tin nhắn"
            rows={2}
            maxLength={MAX_CHARS}
            value={value}
            disabled={inputLocked}
            placeholder="Nhập câu hỏi của bạn…"
            onChange={(e) => setValue(e.target.value.slice(0, MAX_CHARS))}
            onKeyDown={onKeyDown}
            className="min-h-[2.5rem] flex-1 resize-none rounded-xl border border-neutral-300 bg-neutral-50 px-3 py-2 text-base text-neutral-900 transition-colors focus:border-orange-500 focus:bg-white focus:ring-2 focus:ring-orange-500/20 focus:outline-none disabled:bg-neutral-100 sm:text-sm"
          />
          <button
            type="submit"
            aria-label="Gửi"
            disabled={inputLocked || value.trim() === ''}
            className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:opacity-45"
          >
            Gửi
          </button>
        </div>
        {value.length >= COUNTER_FROM && (
          <p className="mt-1 text-right text-xs text-gray-500">
            {value.length}/{MAX_CHARS}
          </p>
        )}
      </form>
      </div>
    </>
  )
}
