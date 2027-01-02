import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import * as usersApi from './api'
import { getMockAdminUsers, updateMockAdminUser } from './mock'
import { defaultUserQuery } from './types'
import { useAdminUsers, useAdminUserActions } from './useAdminUsers'

vi.mock('./mock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./mock')>()
  return {
    ...actual,
    getMockAdminUsers: vi.fn(actual.getMockAdminUsers),
    updateMockAdminUser: vi.fn(actual.updateMockAdminUser),
  }
})
function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}
afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

test('loads users, refreshes after mutation and switches query when filters change', async () => {
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  const query = { ...defaultUserQuery, q: 'customer01' }
  const { result, rerender } = renderHook(
    ({ filters }) => ({ list: useAdminUsers(filters), actions: useAdminUserActions() }),
    { initialProps: { filters: query }, wrapper: createWrapper() },
  )
  await waitFor(() => expect(result.current.list.data?.items[0].is_active).toBe(true))
  expect(result.current.list.source).toBe('demo')
  const id = result.current.list.data!.items[0].id
  await act(async () => {
    await result.current.actions.mutateAsync({ id, patch: { is_active: false } })
  })
  await waitFor(() => expect(result.current.list.data?.items[0].is_active).toBe(false))
  rerender({ filters: { ...query, status: 'active' } })
  await waitFor(() => expect(result.current.list.data?.total).toBe(0))
  expect(updateMockAdminUser).toHaveBeenCalledExactlyOnceWith(id, { is_active: false })
})

test('calls real API when VITE_USE_MOCK_API is not true', async () => {
  vi.stubEnv('VITE_USE_MOCK_API', '')
  const page = {
    items: [
      {
        id: 'u-1',
        username: 'an',
        first_name: 'An',
        last_name: 'Nguyen',
        email: 'an@example.com',
        role: 'customer' as const,
        is_active: true,
      },
    ],
    total: 1,
    page: 1,
    size: 10,
  }
  const listSpy = vi.spyOn(usersApi, 'listAdminUsers').mockResolvedValueOnce(page)
  const updateSpy = vi
    .spyOn(usersApi, 'updateAdminUser')
    .mockResolvedValueOnce({ ...page.items[0], role: 'admin' })

  const { result } = renderHook(
    () => ({ list: useAdminUsers(defaultUserQuery), actions: useAdminUserActions() }),
    { wrapper: createWrapper() },
  )
  expect(result.current.list.source).toBe('api')
  await waitFor(() => expect(result.current.list.data?.items[0].id).toBe('u-1'))
  expect(listSpy).toHaveBeenCalledWith(defaultUserQuery)

  await act(async () => {
    await result.current.actions.mutateAsync({ id: 'u-1', patch: { role: 'admin' } })
  })
  expect(updateSpy).toHaveBeenCalledExactlyOnceWith('u-1', { role: 'admin' })
  expect(getMockAdminUsers).not.toHaveBeenCalled()
  expect(updateMockAdminUser).not.toHaveBeenCalled()
})
