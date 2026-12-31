import { formatProductImageUrl } from '@/lib/productImage'

import type { ChatCard } from './types'

export const formatPrice = (price: number): string =>
  `${Math.round(price)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')}đ`

export function ProductCardView({ card }: { card: ChatCard }) {
  return (
    <a
      href={card.url}
      className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-2 text-left no-underline hover:border-blue-400"
    >
      {card.image_url ? (
        <img
          src={formatProductImageUrl(card.image_url, { aspectRatio: '1:1', width: 160 })}
          alt=""
          className="h-14 w-14 shrink-0 rounded bg-neutral-50 object-contain"
        />
      ) : (
        <span className="h-14 w-14 shrink-0 rounded bg-gray-100" aria-hidden="true" />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-gray-900">{card.name}</span>
        <span className="block text-sm text-blue-700">{formatPrice(card.price)}</span>
        {!card.in_stock && (
          <span className="mt-0.5 inline-block rounded bg-red-50 px-1.5 text-xs text-red-700">
            Hết hàng
          </span>
        )}
      </span>
    </a>
  )
}
