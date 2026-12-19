import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'

import { messages } from '@/lib/messages'
import { StoreRoutes } from '@/routes/StoreRoutes'

const AdminRoutes = lazy(() => import('@/routes/AdminRoutes'))

export default function App() {
  return (
    <Routes>
      <Route
        path="/admin/*"
        element={
          <Suspense fallback={<p role="status">{messages.adminLoading}</p>}>
            <AdminRoutes />
          </Suspense>
        }
      />
      <Route path="/*" element={<StoreRoutes />} />
    </Routes>
  )
}
