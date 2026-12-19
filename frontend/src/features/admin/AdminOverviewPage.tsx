import { Link } from 'react-router-dom'

import { PlaceholderPage } from '@/components/PlaceholderPage'
import { AdminIcon, managementSections } from '@/features/admin/navigation'
import { messages } from '@/lib/messages'

export function AdminOverviewPage() {
  return (
    <>
      <PlaceholderPage
        title={messages.adminOverview}
        className="text-2xl font-semibold tracking-tight"
      />

      <section
        aria-labelledby="admin-management-title"
        className="mt-6 overflow-hidden rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)]"
      >
        <h2
          id="admin-management-title"
          className="border-b border-[color:var(--admin-color-border)] px-4 py-3.5 text-sm font-semibold sm:px-5"
        >
          {messages.adminManagement}
        </h2>
        <ul className="divide-y divide-[color:var(--admin-color-border)]">
          {managementSections.map((section) => (
            <li key={section.path}>
              <Link
                to={`/admin/${section.path}`}
                className="group flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)] sm:gap-5 sm:px-5 motion-reduce:transition-none"
              >
                <AdminIcon
                  name={section.icon}
                  className="size-5 shrink-0 text-[color:var(--admin-color-muted)] group-hover:text-[color:var(--admin-color-accent)]"
                />
                <div className="grid min-w-0 flex-1 gap-1 sm:grid-cols-[minmax(7.5rem,1fr)_minmax(0,2fr)] sm:items-center sm:gap-6">
                  <span className="text-sm font-semibold">{section.title}</span>
                  <span className="text-sm leading-relaxed text-[color:var(--admin-color-muted)]">
                    {section.description}
                  </span>
                </div>
                <AdminIcon
                  name="arrow"
                  className="size-4 shrink-0 text-[color:var(--admin-color-muted)] group-hover:text-[color:var(--admin-color-accent)]"
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
