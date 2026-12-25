export type AdminUserRole = 'customer' | 'admin'

export interface AdminUser {
  id: string
  username: string
  first_name: string | null
  last_name: string | null
  email: string | null
  role: AdminUserRole
  is_active: boolean
}

export interface AdminUserFilters {
  q: string
  role: AdminUserRole | 'all'
  status: 'all' | 'active' | 'inactive'
}

export interface AdminUserQuery extends AdminUserFilters {
  page: number
  size: number
}

export interface AdminUserResult {
  items: AdminUser[]
  total: number
  page: number
  size: number
}

export type AdminUserPatch = { is_active: boolean } | { role: AdminUserRole }

export const defaultUserQuery: AdminUserQuery = {
  q: '',
  role: 'all',
  status: 'all',
  page: 1,
  size: 10,
}

export function displayUserName(user: AdminUser): string {
  return (
    [user.last_name?.trim(), user.first_name?.trim()].filter(Boolean).join(' ') || user.username
  )
}
