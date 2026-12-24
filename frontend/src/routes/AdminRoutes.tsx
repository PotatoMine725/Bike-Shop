import { Link, Route, Routes } from 'react-router-dom'

import { PlaceholderPage } from '@/components/PlaceholderPage'
import { AdminOverviewPage } from '@/features/admin/AdminOverviewPage'
import { managementSections } from '@/features/admin/navigation'
import { AdminOrderDetail } from '@/features/admin/orders/AdminOrderDetail'
import { AdminOrderList } from '@/features/admin/orders/AdminOrderList'
import { AdminProductList } from '@/features/admin/products/AdminProductList'
import { AdminLayout } from '@/layouts/AdminLayout'
import { messages } from '@/lib/messages'

export default function AdminRoutes() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<AdminOverviewPage />} />
        <Route path="orders" element={<AdminOrderList />} />
        <Route path="orders/:id" element={<AdminOrderDetail />} />
        <Route path="products" element={<AdminProductList />} />
        {managementSections
          .filter((section) => section.path !== 'products' && section.path !== 'orders')
          .map((section) => (
            <Route
              key={section.path}
              path={section.path}
              element={
                <>
                  <PlaceholderPage
                    title={section.title}
                    className="text-2xl font-semibold tracking-tight"
                  />
                  <div className="mt-6 rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-5 py-6 text-sm text-[color:var(--admin-color-muted)]">
                    {messages.adminPagePending}
                  </div>
                </>
              }
            />
          ))}
        <Route
          path="*"
          element={
            <>
              <PlaceholderPage
                title={messages.notFound}
                className="text-2xl font-semibold tracking-tight"
              />
              <Link
                to="/admin"
                className="mt-5 inline-flex min-h-10 items-center rounded-sm border border-[color:var(--admin-color-border)] bg-[var(--admin-color-surface)] px-4 text-sm font-semibold text-[color:var(--admin-color-accent)] hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--admin-color-focus)]"
              >
                {messages.adminBackOverview}
              </Link>
            </>
          }
        />
      </Route>
    </Routes>
  )
}
