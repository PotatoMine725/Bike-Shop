import ReactMarkdown from 'react-markdown'

import { ProductCardView } from './ProductCardView'
import type { UiMessage } from './useChat'

/** Assistant text is markdown only: react-markdown drops raw HTML (CHAT-104/122). */
export function MessageBubble({ message }: { message: UiMessage }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-orange-500 px-3.5 py-2 text-sm font-medium text-white">
          {message.content}
        </p>
      </div>
    )
  }
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="max-w-[90%] break-words rounded-2xl rounded-bl-sm bg-neutral-100 px-3.5 py-2 text-sm text-neutral-900 [&_a]:font-semibold [&_a]:text-orange-600 [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        <ReactMarkdown
          components={{
            a: ({ children, href }) => (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            ),
          }}
        >
          {message.content}
        </ReactMarkdown>
      </div>
      {message.cards.length > 0 && (
        <div className="flex w-full max-w-[90%] flex-col gap-2">
          {message.cards.map((card) => (
            <ProductCardView key={card.product_id} card={card} />
          ))}
        </div>
      )}
    </div>
  )
}
