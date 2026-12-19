import { Route, Routes } from 'react-router-dom'

import { PlaceholderPage } from '@/components/PlaceholderPage'
import { AdminOverviewPage } from '@/features/admin/AdminOverviewPage'
import { managementSections } from '@/features/admin/navigation'
import { AdminLayout } from '@/layouts/AdminLayout'
import { messages } from '@/lib/messages'

export default function AdminRoutes() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<AdminOverviewPage />} />
        {managementSections.map((section) => (
          <Route
            key={section.path}
            path={section.path}
            element={
              <>
                <PlaceholderPage title={section.title} />
                <div className="mt-8 rounded-xl border border-slate-200 bg-white px-6 py-10 text-center text-sm text-slate-600 shadow-sm">
                  {messages.adminPagePending}
                </div>
              </>
            }
          />
        ))}
        <Route path="*" element={<PlaceholderPage title={messages.notFound} />} />
      </Route>
    </Routes>
  )
}
