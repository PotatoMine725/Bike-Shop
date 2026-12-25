import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

import { createMockAdminProduct } from '../mock'

import { useCreateAdminProduct } from './useCreateAdminProduct'

vi.mock('../mock', () => ({
  createMockAdminProduct: vi.fn(),
  mockProductCategories: [{ id: 'road', name: 'Đường trường', type: 'bike' }],
  mockProductBrands: [{ id: 'aero', name: 'Aero' }],
}))

function createWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

test('loads demo options, creates a product and invalidates admin product queries', async () => {
  vi.stubEnv('DEV', true)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
  vi.mocked(createMockAdminProduct).mockResolvedValueOnce({
    id: 'new-1',
    name: 'Xe đạp mới',
    slug: 'xe-dap-moi',
    type: 'bike',
    category_id: 'road',
    category_name: 'Đường trường',
    brand_name: 'Aero',
    min_price: 0,
    stock: 0,
    is_active: false,
  })

  const { result } = renderHook(() => useCreateAdminProduct(), {
    wrapper: createWrapper(client),
  })

  expect(result.current.source).toBe('demo')
  await waitFor(() => expect(result.current.isLoadingOptions).toBe(false))
  expect(result.current.isOptionsError).toBe(false)
  expect(result.current.categories).toEqual([{ id: 'road', name: 'Đường trường', type: 'bike' }])
  expect(result.current.brands).toEqual([{ id: 'aero', name: 'Aero' }])

  await act(async () => {
    await result.current.mutateAsync({
      name: 'Xe đạp mới',
      slug: 'xe-dap-moi',
      type: 'bike',
      category_id: 'road',
      brand_id: 'aero',
      description: '',
      is_active: false,
      specs: {},
    })
  })

  expect(createMockAdminProduct).toHaveBeenCalledOnce()
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'products'] })
})

test('disables demo options and mutation outside development', () => {
  vi.stubEnv('DEV', false)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const { result } = renderHook(() => useCreateAdminProduct(), {
    wrapper: createWrapper(client),
  })

  expect(result.current.source).toBe('unavailable')
  expect(result.current.categories).toEqual([])
  expect(result.current.brands).toEqual([])
  expect(createMockAdminProduct).not.toHaveBeenCalled()
})

