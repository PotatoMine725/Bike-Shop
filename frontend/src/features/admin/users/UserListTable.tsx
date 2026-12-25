import { messages } from '@/lib/messages'
import { displayUserName, type AdminUser, type AdminUserPatch } from './types'

interface UserListTableProps {
  users: readonly AdminUser[]
  currentAdminId?: string
  onAction: (user: AdminUser, patch: AdminUserPatch) => void
}
const action =
  'min-h-9 rounded-sm px-2 text-xs font-medium whitespace-nowrap hover:bg-[var(--admin-color-background)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--admin-color-focus)]'

export function UserListTable({ users, currentAdminId, onAction }: UserListTableProps) {
  const m = messages.adminUserManagement
  return (
    <div
      role="region"
      aria-label={m.table}
      tabIndex={0}
      className="overflow-x-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--admin-color-focus)]"
    >
      <table className="w-full min-w-[760px] text-sm">
        <thead className="border-b border-[color:var(--admin-color-border)] bg-[var(--admin-color-background)] text-xs text-[color:var(--admin-color-muted)]">
          <tr>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.name}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.email}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.role}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.status}
            </th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">
              {m.actions}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[color:var(--admin-color-border)]">
          {users.map((user) => {
            const isSelf = user.id === currentAdminId
            const name = displayUserName(user)
            return (
              <tr key={user.id} className="hover:bg-[var(--admin-color-background)]">
                <th scope="row" className="max-w-56 px-4 py-3 text-left font-medium break-words">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{name}</span>
                    {isSelf && (
                      <span className="rounded-sm bg-[var(--admin-color-background)] px-1.5 py-0.5 text-xs font-normal text-[color:var(--admin-color-muted)]">
                        {m.you}
                      </span>
                    )}
                  </div>
                  {name !== user.username && (
                    <p className="mt-0.5 text-xs font-normal text-[color:var(--admin-color-muted)]">
                      {user.username}
                    </p>
                  )}
                </th>
                <td className="max-w-64 px-4 py-3 break-words text-[color:var(--admin-color-muted)]">
                  {user.email ?? m.missingEmail}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span
                    className={`text-xs font-medium ${user.role === 'admin' ? 'text-[color:var(--admin-color-accent)]' : 'text-[color:var(--admin-color-text)]'}`}
                  >
                    {m.roles[user.role]}
                  </span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${user.is_active ? 'text-green-800' : 'text-red-700'}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 rounded-full ${user.is_active ? 'bg-green-600' : 'bg-red-600'}`}
                    />
                    {user.is_active ? m.active : m.inactive}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {isSelf ? (
                    <span className="text-xs text-[color:var(--admin-color-muted)]">
                      {m.currentAccount}
                    </span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        aria-label={m.roleLabel(user.username)}
                        onClick={() =>
                          onAction(user, { role: user.role === 'admin' ? 'customer' : 'admin' })
                        }
                        className={`${action} text-[color:var(--admin-color-accent)]`}
                      >
                        {m.changeRole}
                      </button>
                      <button
                        type="button"
                        aria-label={
                          user.is_active ? m.lockLabel(user.username) : m.unlockLabel(user.username)
                        }
                        onClick={() => onAction(user, { is_active: !user.is_active })}
                        className={`${action} ${user.is_active ? 'text-red-700' : 'text-green-800'}`}
                      >
                        {user.is_active ? m.lock : m.unlock}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
