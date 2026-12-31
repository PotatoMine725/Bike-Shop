import type { ReactNode } from 'react'

import { messages } from '@/lib/messages'

const icons = {
  overview: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  products: (
    <>
      <path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9L12 3Z" />
      <path d="m3.5 7.5 8.5 4.7 8.5-4.7M12 12.2V21M7.8 5.2l8.6 4.7" />
    </>
  ),
  orders: (
    <>
      <path d="M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21V3Z" />
      <path d="M8 7h8m-8 4h8m-8 4h5" />
    </>
  ),
  coupons: (
    <>
      <path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V8Z" />
      <path d="m9 15 6-6M9.5 9.5h.01M14.5 14.5h.01" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 21v-2a6.5 6.5 0 0 1 13 0v2M16 5a3.5 3.5 0 0 1 0 7m1.5 2a5.5 5.5 0 0 1 4 5v2" />
    </>
  ),
  knowledge: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H20v14H5.5A1.5 1.5 0 0 0 4 19.5v-14Z" />
      <path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3M9 9h7m-7 4h5" />
    </>
  ),
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  store: (
    <>
      <path d="M3 9h18l-2-5H5L3 9Zm1 0v11h16V9M9 20v-6h6v6" />
      <path d="M3 9v2a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0V9" />
    </>
  ),
} satisfies Record<string, ReactNode>

export function AdminIcon({
  name,
  className = 'size-5',
}: {
  name: keyof typeof icons
  className?: string
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  )
}

export const managementSections = [
  {
    path: 'products',
    title: messages.products,
    description: messages.adminProductsDescription,
    icon: 'products',
  },
  {
    path: 'orders',
    title: messages.adminOrders,
    description: messages.adminOrdersDescription,
    icon: 'orders',
  },
  {
    path: 'coupons',
    title: messages.adminCoupons,
    description: messages.adminCouponsDescription,
    icon: 'coupons',
  },
  {
    path: 'users',
    title: messages.adminUsers,
    description: messages.adminUsersDescription,
    icon: 'users',
  },
  {
    path: 'kb',
    title: messages.adminKnowledge,
    description: messages.adminKnowledgeDescription,
    icon: 'knowledge',
  },
] as const
