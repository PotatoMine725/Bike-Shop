import {
  displayUserName,
  type AdminUser,
  type AdminUserPatch,
  type AdminUserQuery,
  type AdminUserResult,
} from './types'

export const demoAdminId = 'user-current'

const demoUsers: AdminUser[] = [
  {
    id: demoAdminId,
    username: 'admin-demo',
    first_name: 'Demo',
    last_name: 'Quản trị',
    email: 'admin@example.test',
    role: 'admin',
    is_active: true,
  },
  {
    id: 'user-support',
    username: 'admin-support',
    first_name: 'Hỗ trợ',
    last_name: 'Quản trị',
    email: 'support@example.test',
    role: 'admin',
    is_active: true,
  },
  ...Array.from({ length: 13 }, (_, index): AdminUser => {
    const sequence = String(index + 1).padStart(2, '0')
    return {
      id: `user-${sequence}`,
      username: `customer${sequence}`,
      first_name: index === 12 ? null : `Mẫu ${sequence}`,
      last_name: index === 12 ? null : 'Khách',
      email: index === 12 || index === 5 ? null : `customer${sequence}@example.test`,
      role: 'customer',
      is_active: ![1, 7, 12].includes(index),
    }
  }),
]

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
}

export function filterAdminUsers(
  users: readonly AdminUser[],
  query: AdminUserQuery,
): AdminUserResult {
  const search = normalizeSearch(query.q)
  const matches = users
    .filter((user) => {
      const matchesSearch = [displayUserName(user), user.username, user.email ?? ''].some((value) =>
        normalizeSearch(value).includes(search),
      )
      const matchesRole = query.role === 'all' || user.role === query.role
      const matchesStatus = query.status === 'all' || user.is_active === (query.status === 'active')
      return matchesSearch && matchesRole && matchesStatus
    })
    .sort((a, b) => a.username.localeCompare(b.username, 'en') || a.id.localeCompare(b.id, 'en'))
  const start = (query.page - 1) * query.size
  return {
    items: matches.slice(start, start + query.size),
    total: matches.length,
    page: query.page,
    size: query.size,
  }
}

export function getMockAdminUsers(query: AdminUserQuery): Promise<AdminUserResult> {
  return Promise.resolve(filterAdminUsers(demoUsers, query))
}

export async function updateMockAdminUser(id: string, patch: AdminUserPatch): Promise<AdminUser> {
  const index = demoUsers.findIndex((user) => user.id === id)
  if (index < 0) throw new Error('User not found')
  if (id === demoAdminId) throw new Error('Cannot change the current admin account')
  const updated: AdminUser = { ...demoUsers[index], ...patch }
  demoUsers[index] = updated
  return updated
}
