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
    <div
      role="dialog"
      aria-label="Trợ lý Bike Shop"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="fixed inset-0 z-50 flex flex-col border border-gray-200 bg-white shadow-2xl sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[560px] sm:w-[380px] sm:rounded-xl"
    >
      <header className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-gray-900">Trợ lý Bike Shop</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Cuộc trò chuyện mới"
            onClick={chat.reset}
            className="rounded px-2 py-1 text-xs text-gray-600 hover:bg-gray-100"
          >
            Mới
          </button>
          <button
            type="button"
            aria-label="Đóng trợ lý chat"
            onClick={onClose}
            className="rounded px-2 py-1 text-gray-600 hover:bg-gray-100"
          >
            ✕
          </button>
        </div>
      </header>
      <p className="bg-amber-50 px-4 py-1.5 text-xs text-amber-800">{PRIVACY}</p>

      <div
        role="log"
        aria-live="polite"
        className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3"
      >
        {messages.length === 0 && (
          <div className="flex flex-col gap-3">
            <p className="max-w-[90%] rounded-2xl rounded-bl-sm bg-gray-100 px-3 py-2 text-sm text-gray-900">
              {GREETING}
            </p>
            <div className="flex flex-col items-start gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={inputLocked}
                  onClick={() => void chat.send(s)}
                  className="rounded-full border border-blue-300 px-3 py-1 text-left text-sm text-blue-700 hover:bg-blue-50 disabled:opacity-50"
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
        className="border-t border-gray-200 p-3"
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
            className="min-h-[2.5rem] flex-1 resize-none rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none disabled:bg-gray-50"
          />
          <button
            type="submit"
            aria-label="Gửi"
            disabled={inputLocked || value.trim() === ''}
            className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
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
  )
}
