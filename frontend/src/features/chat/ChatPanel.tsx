import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { messages as uiMessages } from '@/lib/messages'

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
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight > 0) {
      el.style.height = `${Math.min(el.scrollHeight, 112)}px`
    }
  }, [value])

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
      data-chat-panel=""
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="absolute right-0 bottom-0 flex h-[min(78dvh,600px)] w-[calc(100vw-1.5rem)] flex-col bg-white sm:h-[560px] sm:w-[380px]"
    >
      <header
        style={{ '--chat-i': 0 } as React.CSSProperties}
        data-chat-header=""
        className="chat-stagger-item flex items-center gap-3 border-b border-neutral-200/80 bg-white px-4 py-3.5"
      >
        <span
          aria-hidden="true"
          data-chat-avatar=""
          className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-orange-500/12 text-orange-600"
        >
          <svg
            viewBox="0 0 20 20"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 11V9.5a6 6 0 0 1 12 0V11" />
            <rect x="2.6" y="10.2" width="3.4" height="5" rx="1.4" />
            <rect x="14" y="10.2" width="3.4" height="5" rx="1.4" />
            <path d="M15.7 15.2c0 1.6-1.6 2.6-4.2 2.6" />
          </svg>
          <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-bold tracking-tight text-neutral-900">
            Trợ lý Bike Shop
          </h2>
          <p className="truncate text-[11.5px] text-neutral-500">
            {uiMessages.chatAssistantSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Cuộc trò chuyện mới"
            title="Cuộc trò chuyện mới"
            onClick={chat.reset}
            className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7" />
              <path d="M13.5 2.8v2.5H11" />
            </svg>
            <span>Mới</span>
          </button>
          <button
            type="button"
            aria-label="Đóng trợ lý chat"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 14 14"
              className="h-3.5 w-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M3 3l8 8M11 3l-8 8" />
            </svg>
          </button>
        </div>
      </header>

      <div
        style={{ '--chat-i': 1 } as React.CSSProperties}
        data-chat-privacy=""
        className="chat-stagger-item flex items-start gap-2 border-b border-neutral-100 bg-neutral-50/80 px-4 py-2 text-[11px] leading-relaxed text-neutral-500"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8 1.8 3 3.8v3.7c0 3.2 2.1 5.6 5 6.7 2.9-1.1 5-3.5 5-6.7V3.8L8 1.8z" />
        </svg>
        <p>{PRIVACY}</p>
      </div>

      <div
        role="log"
        aria-live="polite"
        style={{ '--chat-i': 2 } as React.CSSProperties}
        className="chat-stagger-item flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4"
      >
        {messages.length === 0 && (
          <div className="flex flex-col gap-3">
            <p className="chat-msg-pop max-w-[90%] rounded-[18px] rounded-tl-[5px] bg-neutral-100 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-neutral-800">
              {GREETING}
            </p>
            <div className="flex flex-col items-start gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={inputLocked}
                  onClick={() => void chat.send(s)}
                  data-chat-suggestion=""
                  className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-left text-[13px] font-medium text-neutral-700 shadow-2xs transition-all hover:border-orange-400 hover:bg-orange-50/70 hover:text-orange-700 active:scale-[0.98] disabled:opacity-50"
                >
                  <span aria-hidden="true" className="text-orange-500">
                    →
                  </span>
                  <span>{s}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <MessageBubble key={m.id} message={m} />
        ))}
        {toolLabel && (
          <p className="flex items-center gap-1.5 text-xs italic text-neutral-500">
            <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-orange-500" />
            {toolLabel}
          </p>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
            <p>{error.message}</p>
            {lockSeconds > 0 ? (
              <p className="mt-1 opacity-80">Đợi {lockSeconds} giây để gửi tiếp.</p>
            ) : (
              <button
                type="button"
                onClick={() => void chat.retry()}
                className="mt-1.5 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold hover:bg-red-100"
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
        style={{ '--chat-i': 3 } as React.CSSProperties}
        data-chat-form=""
        className="chat-stagger-item border-t border-neutral-100 bg-white px-3.5 pt-2.5 pb-[max(0.85rem,env(safe-area-inset-bottom))]"
      >
        <div
          data-chat-composer=""
          className="flex items-end gap-2 rounded-2xl border border-neutral-200/90 bg-neutral-100/80 p-1.5 pl-3.5 transition-all focus-within:border-orange-500/70 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/15"
        >
          <textarea
            ref={inputRef}
            aria-label="Nhập tin nhắn"
            rows={1}
            maxLength={MAX_CHARS}
            value={value}
            disabled={inputLocked}
            placeholder="Nhập câu hỏi của bạn…"
            onChange={(e) => setValue(e.target.value.slice(0, MAX_CHARS))}
            onKeyDown={onKeyDown}
            className="max-h-28 min-h-[2.25rem] flex-1 resize-none bg-transparent py-1.5 text-sm leading-5 text-neutral-900 placeholder:text-neutral-400 focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            aria-label="Gửi"
            disabled={inputLocked || value.trim() === ''}
            data-chat-send=""
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-orange-500 text-white transition-all hover:bg-orange-600 active:scale-90 disabled:cursor-not-allowed disabled:bg-neutral-300 disabled:text-white/80"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 13V3.5M3.8 7.4 8 3.2l4.2 4.2" />
            </svg>
          </button>
        </div>
        {value.length >= COUNTER_FROM && (
          <p className="mt-1.5 pr-1 text-right text-[11px] font-medium text-neutral-400">
            {value.length}/{MAX_CHARS}
          </p>
        )}
      </form>
    </div>
  )
}
