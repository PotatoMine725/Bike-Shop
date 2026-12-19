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
                <PlaceholderPage
                  title={section.title}
                  className="text-2xl font-semibold tracking-tight"
                />
                <div className="mt-6 rounded-md border border-slate-200 bg-white px-5 py-6 text-sm text-slate-600">
                  {messages.adminPagePending}
                </div>
              </>
            }
          />
        ))}
        <Route
          path="*"
          element={
            <PlaceholderPage
              title={messages.notFound}
              className="text-2xl font-semibold tracking-tight"
            />
          }
        />
      </Route>
    </Routes>
  )
}
