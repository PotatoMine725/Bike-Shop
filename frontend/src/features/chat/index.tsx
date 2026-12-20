import { Component, type ReactNode } from 'react'

import ChatWidgetInner from './ChatWidget'

export { clearStoredChatSession } from './session'
export type { ChatCard, ChatMessage } from './types'

/** A failed chat chunk must never take the storefront down; the chat just disappears. */
export class ChatErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** Mount once in the storefront layout (CHAT-100). Bubble is eager, the panel is code-split. */
export function ChatWidget() {
  return (
    <ChatErrorBoundary>
      <ChatWidgetInner />
    </ChatErrorBoundary>
  )
}
