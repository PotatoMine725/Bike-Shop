import { filterAdminUsers, getMockAdminUsers, updateMockAdminUser, demoAdminId } from './mock'
import { defaultUserQuery, displayUserName, type AdminUser } from './types'

const users: AdminUser[] = [
  {
    id: '2',
    username: 'customer02',
    first_name: 'Đăng',
    last_name: 'Nguyễn',
    email: null,
    role: 'customer',
    is_active: false,
  },
  {
    id: '1',
    username: 'customer01',
    first_name: null,
    last_name: null,
    email: 'sample@example.test',
    role: 'customer',
    is_active: true,
  },
  {
    id: '3',
    username: 'admin-demo',
    first_name: 'An',
    last_name: 'Trần',
    email: 'admin@example.test',
    role: 'admin',
    is_active: true,
  },
]

test('displays Vietnamese names with a username fallback when name is missing', () => {
  expect(displayUserName(users[0])).toBe('Nguyễn Đăng')
  expect(displayUserName(users[1])).toBe('customer01')
  expect(displayUserName({ ...users[0], first_name: null })).toBe('Nguyễn')
})

test('searches names, usernames and nullable emails without accents and combines filters', () => {
  expect(
    filterAdminUsers(users, {
      ...defaultUserQuery,
      q: ' NGUYEN DANG ',
      role: 'customer',
      status: 'inactive',
    }).items,
  ).toEqual([users[0]])
  expect(filterAdminUsers(users, { ...defaultUserQuery, q: 'CUSTOMER01' }).items).toEqual([
    users[1],
  ])
  expect(filterAdminUsers(users, { ...defaultUserQuery, q: 'SAMPLE@EXAMPLE.TEST' }).items).toEqual([
    users[1],
  ])
  expect(filterAdminUsers(users, { ...defaultUserQuery, q: 'nguyen', role: 'admin' }).total).toBe(0)
  expect(filterAdminUsers(users, { ...defaultUserQuery, q: '  ' }).total).toBe(3)
})

test('sorts and paginates without mutating the source and returns empty results', () => {
  const rows = Array.from({ length: 13 }, (_, i) => ({
    ...users[0],
    id: String(i + 1),
    username: `customer${String(i + 1).padStart(2, '0')}`,
  })).reverse()
  expect(filterAdminUsers(rows, defaultUserQuery).items.map((user) => user.id)).toEqual([
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8',
    '9',
    '10',
  ])
  expect(filterAdminUsers(rows, { ...defaultUserQuery, page: 2 })).toMatchObject({
    total: 13,
    page: 2,
    items: rows.slice(0, 3).reverse(),
  })
  expect(rows[0].id).toBe('13')
  expect(filterAdminUsers(rows, { ...defaultUserQuery, q: 'missing' })).toEqual({
    items: [],
    total: 0,
    page: 1,
    size: 10,
  })
})

test('uses one demo catalog for locking, unlocking and changing user roles', async () => {
  const result = await getMockAdminUsers(defaultUserQuery)
  expect(result.total).toBe(15)
  expect(result.items.some((user) => user.id === demoAdminId)).toBe(true)
  const user = (await getMockAdminUsers({ ...defaultUserQuery, q: 'customer01' })).items[0]
  const locked = await updateMockAdminUser(user.id, { is_active: false })
  expect(locked).toMatchObject({ id: user.id, is_active: false, role: 'customer' })
  expect(
    (await getMockAdminUsers({ ...defaultUserQuery, q: 'customer01', status: 'active' })).total,
  ).toBe(0)
  expect(await updateMockAdminUser(user.id, { is_active: true })).toMatchObject({ is_active: true })
  expect(await updateMockAdminUser(user.id, { role: 'admin' })).toMatchObject({
    role: 'admin',
    is_active: true,
  })
  expect(
    (await getMockAdminUsers({ ...defaultUserQuery, q: 'customer01', role: 'admin' })).total,
  ).toBe(1)
})

test('rejects self-lock, self-role change and unknown IDs without changing the demo actor', async () => {
  await expect(updateMockAdminUser(demoAdminId, { is_active: false })).rejects.toThrow()
  await expect(updateMockAdminUser(demoAdminId, { role: 'customer' })).rejects.toThrow()
  await expect(updateMockAdminUser('unknown', { is_active: false })).rejects.toThrow()
  const actor = (await getMockAdminUsers({ ...defaultUserQuery, q: 'admin-demo' })).items[0]
  expect(actor).toMatchObject({ id: demoAdminId, role: 'admin', is_active: true })
})
