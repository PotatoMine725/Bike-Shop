import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

import { apiClient } from '@/api/client'

import { getMockDashboardStats } from './mock'
import type { DashboardStats, DateRange } from './types'
import { useDashboardStats } from './useDashboardStats'

vi.mock('./mock', () => ({ getMockDashboardStats: vi.fn() }))

const firstRange: DateRange = { from: '2026-12-13', to: '2026-12-19' }
const secondRange: DateRange = { from: '2026-12-01', to: '2026-12-19' }

const firstStats: DashboardStats = {
  revenue: 12_500_000,
  total_orders: 2,
  top_products: [],
  low_stock_variants: [],
  orders_by_status: {
    pending_payment: 1,
    paid: 1,
    processing: 0,
    shipping: 0,
    delivered: 0,
    cancelled: 0,
    refunding: 0,
    refunded: 0,
  },
}

const secondStats: DashboardStats = {
  revenue: 23_000_000,
  total_orders: 3,
  top_products: [{ product_id: 'road', product_name: 'Aero R2', quantity_sold: 2 }],
  low_stock_variants: [],
  orders_by_status: { ...firstStats.orders_by_status, delivered: 1 },
}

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

test('loads demo statistics and refetches by the selected date range', async () => {
  vi.stubEnv('DEV', true)
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  let resolveNext!: (data: DashboardStats) => void
  const nextResult = new Promise<DashboardStats>((resolve) => {
    resolveNext = resolve
  })
  vi.mocked(getMockDashboardStats)
    .mockResolvedValueOnce(firstStats)
    .mockReturnValueOnce(nextResult)
  const { result, rerender } = renderHook(({ range }) => useDashboardStats(range), {
    initialProps: { range: firstRange },
    wrapper: createWrapper(),
  })

  await waitFor(() => expect(result.current.data).toEqual(firstStats))
  expect(result.current.source).toBe('demo')
  expect(getMockDashboardStats).toHaveBeenCalledWith(firstRange)

  rerender({ range: secondRange })
  expect(result.current.data).toEqual(firstStats)
  expect(result.current.isPlaceholderData).toBe(true)
  expect(result.current.isFetching).toBe(true)
  resolveNext(secondStats)
  await waitFor(() => expect(result.current.data).toEqual(secondStats))
  expect(getMockDashboardStats).toHaveBeenCalledWith(secondRange)
  expect(getMockDashboardStats).toHaveBeenCalledTimes(2)
})

test('loads statistics from real backend API outside demo mode', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
    data: {
      revenue: 38_500_000,
      total_orders: 2,
      orders_by_status: {
        pending_payment: 1,
        paid: 1,
        processing: 0,
        shipping: 0,
        delivered: 0,
        cancelled: 0,
        refunding: 0,
        refunded: 0,
      },
      top_products: [{ product_id: 31, product_name: 'Xe đạp road A', quantity_sold: 2 }],
      low_stock_variants: [],
    },
  })

  const { result } = renderHook(() => useDashboardStats(firstRange), {
    wrapper: createWrapper(),
  })

  expect(result.current.source).toBe('api')
  await waitFor(() => expect(result.current.data?.revenue).toBe(38_500_000))
  expect(result.current.data?.top_products[0]?.product_id).toBe('31')
  expect(get).toHaveBeenCalledWith('/admin/stats', { params: firstRange })
  expect(getMockDashboardStats).not.toHaveBeenCalled()
})
