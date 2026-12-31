import brandMarkUrl from '@/assets/brand-mark.png'
import { messages } from '@/lib/messages'

interface BrandLogoProps {
  size?: 'sm' | 'md'
  alwaysLight?: boolean
}

export function BrandLogo({ size = 'md', alwaysLight = false }: BrandLogoProps) {
  const iconSize =
    size === 'sm' ? 'h-5 w-5 translate-y-[2px]' : 'h-7 w-7 translate-y-[3px] sm:h-8 sm:w-8'
  const textSize = size === 'sm' ? 'text-sm' : 'text-[22px] sm:text-[26px]'

  return (
    <span
      className="inline-flex items-baseline leading-none font-bold tracking-[-0.02em]"
      style={{ fontFamily: "'Fredoka', 'Be Vietnam Pro', sans-serif" }}
    >
      <span className="sr-only">{messages.appName}</span>
      <img
        src={brandMarkUrl}
        alt=""
        aria-hidden="true"
        className={`${alwaysLight ? '' : 'brand-mark-img '}mr-[1px] shrink-0 object-contain opacity-90 brightness-0 invert ${iconSize}`}
      />
      <span
        aria-hidden="true"
        className={`${alwaysLight ? '' : 'brand-logo-ike '}text-[#f0ebe1] ${textSize}`}
      >
        {'ike '}
        <span className={`${alwaysLight ? '' : 'brand-logo-shop '}text-[#e6843c]`}>Shop</span>
      </span>
    </span>
  )
}
