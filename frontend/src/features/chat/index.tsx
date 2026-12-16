import { lazy, Suspense } from 'react'

export { clearStoredChatSession } from './session'
export type { ChatCard, ChatMessage } from './types'

const LazyChatWidget = lazy(() => import('./ChatWidget'))

/** Mount once in the storefront layout (CHAT-100). Code-split; needs no outer Suspense. */
export function ChatWidget() {
  return (
    <Suspense fallback={null}>
      <LazyChatWidget />
    </Suspense>
  )
}
