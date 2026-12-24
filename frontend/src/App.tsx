import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'

import { messages } from '@/lib/messages'
import { AdminChunkLoadError, AdminRouteErrorBoundary } from '@/routes/AdminRouteErrorBoundary'
import { StoreRoutes } from '@/routes/StoreRoutes'

const AdminRoutes = lazy(() =>
  import('@/routes/AdminRoutes').catch((error: unknown) => {
    throw new AdminChunkLoadError(error)
  }),
)

export default function App() {
  return (
    <Routes>
      <Route
        path="/admin/*"
        element={
          <AdminRouteErrorBoundary>
            <Suspense fallback={<p role="status">{messages.adminLoading}</p>}>
              <AdminRoutes />
            </Suspense>
          </AdminRouteErrorBoundary>
        }
      />
      <Route path="/*" element={<StoreRoutes />} />
    </Routes>
  )
}
