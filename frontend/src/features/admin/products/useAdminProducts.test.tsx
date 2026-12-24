import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

import { getMockAdminProducts } from './mock'
import { defaultProductQuery } from './types'
import { useAdminProducts } from './useAdminProducts'

vi.mock('./mock', () => ({
  getMockAdminProducts: vi.fn(),
  mockProductCategories: [{ id: 'road', name: 'Road' }],
}))

function createWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

test('loads demo products and changes the query when page or filters change', async () => {
  vi.stubEnv('DEV', true)
  const initial = { items: [], total: 12, page: 1, size: 10 }
  const nextPage = { items: [], total: 12, page: 2, size: 10 }
  const changed = { items: [], total: 1, page: 1, size: 10 }
  let resolveNext!: (data: typeof nextPage) => void
  const nextResult = new Promise<typeof nextPage>((resolve) => {
    resolveNext = resolve
  })
  vi.mocked(getMockAdminProducts)
    .mockResolvedValueOnce(initial)
    .mockReturnValueOnce(nextResult)
    .mockResolvedValueOnce(changed)
  const { result, rerender } = renderHook(({ query }) => useAdminProducts(query), {
    initialProps: { query: defaultProductQuery },
    wrapper: createWrapper(),
  })
  await waitFor(() => expect(result.current.data).toEqual(initial))
  expect(result.current.source).toBe('demo')
  await waitFor(() => expect(result.current.categories).toEqual([{ id: 'road', name: 'Road' }]))
  rerender({ query: { ...defaultProductQuery, page: 2 } })
  expect(result.current.data).toEqual(initial)
  expect(result.current.isPlaceholderData).toBe(true)
  expect(result.current.isFetching).toBe(true)
  resolveNext(nextPage)
  await waitFor(() => expect(result.current.data).toEqual(nextPage))
  const next = { ...defaultProductQuery, q: 'road' }
  rerender({ query: next })
  await waitFor(() => expect(result.current.data).toEqual(changed))
  expect(getMockAdminProducts).toHaveBeenLastCalledWith(next)
})

test('does not load demo data outside development', () => {
  vi.stubEnv('DEV', false)
  const { result } = renderHook(() => useAdminProducts(defaultProductQuery), {
    wrapper: createWrapper(),
  })
  expect(result.current.source).toBe('unavailable')
  expect(result.current.categories).toEqual([])
  expect(result.current.data).toBeUndefined()
  expect(result.current.fetchStatus).toBe('idle')
  expect(getMockAdminProducts).not.toHaveBeenCalled()
})
