import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

import { apiClient } from '@/api/client'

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
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

test('loads demo options, creates a product and invalidates admin product queries', async () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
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

test('loads options and creates product via backend API outside demo mode', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  vi.spyOn(apiClient, 'get').mockImplementation(async (url) => {
    if (url === '/admin/categories') {
      return { data: [{ id: 1, name: 'Đường trường', slug: 'road', parent_id: null, type: 'bike' }] }
    }
    return { data: [{ id: 10, name: 'Aero', slug: 'aero', logo_url: null }] }
  })
  const post = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
    data: {
      id: 9,
      name: 'Xe đạp API',
      slug: 'xe-dap-api',
      type: 'bike',
      category_id: 1,
      category_name: 'Đường trường',
      brand_id: 10,
      brand_name: 'Aero',
      description: '',
      min_price: 0,
      stock: 0,
      is_active: false,
      variants: [],
      images: [],
    },
  })

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const invalidateSpy = vi.spyOn(client, 'invalidateQueries')
  const { result } = renderHook(() => useCreateAdminProduct(), {
    wrapper: createWrapper(client),
  })

  expect(result.current.source).toBe('api')
  await waitFor(() => expect(result.current.isLoadingOptions).toBe(false))
  expect(result.current.categories).toEqual([{ id: '1', name: 'Đường trường', type: 'bike' }])
  expect(result.current.brands).toEqual([{ id: '10', name: 'Aero' }])

  await act(async () => {
    await result.current.mutateAsync({
      name: 'Xe đạp API',
      slug: 'xe-dap-api',
      type: 'bike',
      category_id: '1',
      brand_id: '10',
      description: '',
      is_active: false,
      specs: {},
    })
  })

  expect(post).toHaveBeenCalledWith('/admin/products', expect.objectContaining({ slug: 'xe-dap-api' }))
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['admin', 'products'] })
  expect(createMockAdminProduct).not.toHaveBeenCalled()
})

