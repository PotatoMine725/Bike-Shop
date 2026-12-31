import { Link, Route, Routes } from 'react-router-dom'

import { PlaceholderPage } from '@/components/PlaceholderPage'
import { AdminOverviewPage } from '@/features/admin/AdminOverviewPage'
import { AdminCouponList } from '@/features/admin/coupons/AdminCouponList'
import { AdminOrderDetail } from '@/features/admin/orders/AdminOrderDetail'
import { AdminOrderList } from '@/features/admin/orders/AdminOrderList'
import { AdminProductList } from '@/features/admin/products/AdminProductList'
import { AdminProductCreatePage } from '@/features/admin/products/create/AdminProductCreatePage'
import { AdminProductEditPage } from '@/features/admin/products/management/AdminProductEditPage'
import { AdminUserList } from '@/features/admin/users/AdminUserList'
import { KbPage } from '@/features/admin-kb/KbPage'
import { AdminLayout } from '@/layouts/AdminLayout'
import { messages } from '@/lib/messages'
import { AdminRoute } from '@/routes/AdminRoute'

export default function AdminRoutes() {
  return (
    <Routes>
      <Route element={<AdminRoute />}>
        <Route element={<AdminLayout />}>
        <Route index element={<AdminOverviewPage />} />
        <Route path="orders" element={<AdminOrderList />} />
        <Route path="orders/:id" element={<AdminOrderDetail />} />
        <Route path="coupons" element={<AdminCouponList />} />
        <Route path="products" element={<AdminProductList />} />
        <Route path="products/new" element={<AdminProductCreatePage />} />
        <Route path="products/:id/edit" element={<AdminProductEditPage />} />
        <Route path="users" element={<AdminUserList />} />
        <Route path="kb" element={<KbPage />} />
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
      </Route>
    </Routes>
  )
}
