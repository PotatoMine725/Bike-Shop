import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

import { apiClient } from '@/api/client'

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
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

test('loads demo products and changes the query when page or filters change', async () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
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

test('loads products from backend API outside demo mode', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/admin/categories') {
      return { data: [{ id: 1, name: 'Đường trường', slug: 'road', parent_id: null, type: 'bike' }] }
    }
    return {
      data: { items: [], page: 1, page_size: 10, total: 0 },
    }
  })

  const { result } = renderHook(() => useAdminProducts(defaultProductQuery), {
    wrapper: createWrapper(),
  })
  expect(result.current.source).toBe('api')
  await waitFor(() =>
    expect(result.current.data).toEqual({ items: [], page: 1, size: 10, total: 0 }),
  )
  await waitFor(() =>
    expect(result.current.categories).toEqual([{ id: '1', name: 'Đường trường', type: 'bike' }]),
  )
  expect(getMockAdminProducts).not.toHaveBeenCalled()
})
