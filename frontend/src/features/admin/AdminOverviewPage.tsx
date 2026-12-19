import { Link } from 'react-router-dom'

import { PlaceholderPage } from '@/components/PlaceholderPage'
import { AdminIcon, managementSections } from '@/features/admin/navigation'
import { messages } from '@/lib/messages'

export function AdminOverviewPage() {
  return (
    <>
      <PlaceholderPage title={messages.adminOverview} />
      <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
        {messages.adminOverviewDescription}
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {managementSections.map((section) => (
          <Link
            key={section.path}
            to={`/admin/${section.path}`}
            className="group flex min-h-44 flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-blue-300 hover:bg-blue-50/30 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 motion-reduce:transition-none"
          >
            <div className="flex items-center justify-between gap-4">
              <span className="flex size-11 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                <AdminIcon name={section.icon} className="size-6" />
              </span>
              <AdminIcon
                name="arrow"
                className="size-5 text-slate-500 transition-transform group-hover:translate-x-1 group-hover:text-blue-700 motion-reduce:transform-none motion-reduce:transition-none"
              />
            </div>
            <h2 className="mt-5 text-base font-semibold tracking-tight text-slate-900">
              {section.title}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">{section.description}</p>
          </Link>
        ))}
      </div>
    </>
  )
}
