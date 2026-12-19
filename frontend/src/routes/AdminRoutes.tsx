import { PlaceholderPage } from '@/components/PlaceholderPage'
import { AdminLayout } from '@/layouts/AdminLayout'
import { messages } from '@/lib/messages'

export default function AdminRoutes() {
  return (
    <AdminLayout>
      <PlaceholderPage title={messages.adminOverview} />
    </AdminLayout>
  )
}
