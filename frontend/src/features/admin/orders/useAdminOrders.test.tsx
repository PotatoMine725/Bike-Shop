import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import * as ordersApi from './api'
import { changeMockOrderStatus, getMockAdminOrder, getMockAdminOrders, resetDemoOrders } from './mock'
import { defaultOrderQuery } from './types'
import { useAdminOrder, useAdminOrderActions, useAdminOrders } from './useAdminOrders'

vi.mock('./mock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./mock')>()
  return {
    ...actual,
    getMockAdminOrders: vi.fn(actual.getMockAdminOrders),
    getMockAdminOrder: vi.fn(actual.getMockAdminOrder),
    changeMockOrderStatus: vi.fn(actual.changeMockOrderStatus),
  }
})

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper: Wrapper }
}
afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

beforeEach(() => {
  vi.stubEnv('VITE_USE_MOCK_API', 'true')
  resetDemoOrders()
})

test('loads list and detail, then refreshes both queries after a status mutation', async () => {
  vi.stubEnv('DEV', true)
  const { wrapper } = setup()
  const { result } = renderHook(
    () => ({
      list: useAdminOrders(defaultOrderQuery),
      detail: useAdminOrder(2),
      actions: useAdminOrderActions(),
    }),
    { wrapper },
  )
  await waitFor(() => expect(result.current.list.data?.total).toBe(15))
  await waitFor(() => expect(result.current.detail.data?.status).toBe('paid'))
  await act(async () => {
    await result.current.actions.mutateAsync({
      kind: 'status',
      id: 2,
      status: 'processing',
    })
  })
  await waitFor(() => expect(result.current.detail.data?.status).toBe('processing'))
  expect(result.current.list.data?.items.find((item) => item.id === 2)?.status).toBe('processing')
  expect(getMockAdminOrders).toHaveBeenCalledTimes(2)
  expect(getMockAdminOrder).toHaveBeenCalledTimes(2)
})

test('uses real API endpoints and never loads fixture data outside mock mode', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  const page = await getMockAdminOrders(defaultOrderQuery)
  const order = await getMockAdminOrder(2)
  if (!order) throw new Error('Missing order fixture')
  vi.clearAllMocks()
  const listSpy = vi.spyOn(ordersApi, 'listAdminOrders').mockResolvedValue(page)
  const detailSpy = vi.spyOn(ordersApi, 'getAdminOrder').mockResolvedValue(order)
  const statusSpy = vi
    .spyOn(ordersApi, 'changeAdminOrderStatus')
    .mockResolvedValueOnce({ ...order, status: 'processing' })

  const { wrapper } = setup()
  const { result } = renderHook(
    () => ({
      list: useAdminOrders(defaultOrderQuery),
      detail: useAdminOrder(2),
      actions: useAdminOrderActions(),
    }),
    { wrapper },
  )
  expect(result.current.list.source).toBe('api')
  expect(result.current.detail.source).toBe('api')
  await waitFor(() => expect(result.current.list.data?.total).toBe(15))
  await waitFor(() => expect(result.current.detail.data?.id).toBe(2))
  await act(async () => {
    await result.current.actions.mutateAsync({ kind: 'status', id: 2, status: 'processing' })
  })
  expect(listSpy).toHaveBeenCalledTimes(2)
  expect(detailSpy).toHaveBeenCalledWith(2)
  expect(statusSpy).toHaveBeenCalledWith(2, 'processing')
  expect(getMockAdminOrder).not.toHaveBeenCalled()
  expect(getMockAdminOrders).not.toHaveBeenCalled()
  expect(changeMockOrderStatus).not.toHaveBeenCalled()
})

test('keeps the previous table while a page or a filter is loading', async () => {
  vi.stubEnv('DEV', true)
  const { wrapper } = setup()
  const { result, rerender } = renderHook((query) => useAdminOrders(query), {
    initialProps: defaultOrderQuery,
    wrapper,
  })
  await waitFor(() => expect(result.current.data?.page).toBe(1))
  rerender({ ...defaultOrderQuery, page: 2 })
  expect(result.current.isPlaceholderData).toBe(true)
  expect(result.current.data?.page).toBe(1)
  await waitFor(() => expect(result.current.data?.page).toBe(2))
  rerender({ ...defaultOrderQuery, q: 'missing' })
  expect(result.current.data?.page).toBe(2)
  await waitFor(() => expect(result.current.data?.total).toBe(0))
})

test('rejects contradictory payment labels before caching the list', async () => {
  vi.stubEnv('DEV', true)
  const page = await getMockAdminOrders(defaultOrderQuery)
  const first = page.items[0]
  vi.mocked(getMockAdminOrders).mockResolvedValueOnce({
    ...page,
    items: [{ ...first, status: 'cancelled', payment_status: 'paid' }],
  })
  const { wrapper } = setup()
  const { result } = renderHook(() => useAdminOrders(defaultOrderQuery), { wrapper })
  await waitFor(() => expect(result.current.isError).toBe(true))
  expect(result.current.data).toBeUndefined()
})

test('keeps a consistent cached order when a mutation returns an invalid payment state', async () => {
  vi.stubEnv('DEV', true)
  const { wrapper } = setup()
  const { result } = renderHook(
    () => ({ detail: useAdminOrder(2), actions: useAdminOrderActions() }),
    { wrapper },
  )
  await waitFor(() => expect(result.current.detail.data?.status).toBe('paid'))
  const order = result.current.detail.data
  if (!order) throw new Error('Missing paid order fixture')
  vi.mocked(changeMockOrderStatus).mockResolvedValueOnce({
    ...order,
    status: 'processing',
    payment: { status: 'unpaid' },
  })
  await act(async () => {
    await expect(
      result.current.actions.mutateAsync({ kind: 'status', id: 2, status: 'processing' }),
    ).rejects.toThrow('Inconsistent order and payment status')
  })
  expect(result.current.detail.data).toEqual(order)
})

test('accepts review payment status for pending_payment and refunded orders from real API', async () => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('VITE_USE_MOCK_API', '')
  const page = await getMockAdminOrders(defaultOrderQuery)
  const order = await getMockAdminOrder(2)
  if (!order) throw new Error('Missing order fixture')
  const first = page.items[0]
  vi.clearAllMocks()

  const reviewItems = [
    { ...first, id: 101, status: 'pending_payment' as const, payment_status: 'review' as const },
    { ...first, id: 102, status: 'refunded' as const, payment_status: 'review' as const },
  ]
  vi.spyOn(ordersApi, 'listAdminOrders').mockResolvedValueOnce({
    ...page,
    items: reviewItems,
    total: 2,
  })
  vi.spyOn(ordersApi, 'getAdminOrder')
    .mockResolvedValueOnce({
      ...order,
      id: 101,
      status: 'pending_payment',
      payment: { status: 'review', review_reason: 'amount_mismatch' },
    })
    .mockResolvedValueOnce({
      ...order,
      id: 102,
      status: 'refunded',
      payment: { status: 'review', review_reason: 'refund_failed_after_refunded' },
    })

  const { wrapper } = setup()
  const { result } = renderHook(
    () => ({
      list: useAdminOrders(defaultOrderQuery),
      pendingDetail: useAdminOrder(101),
      refundedDetail: useAdminOrder(102),
    }),
    { wrapper },
  )

  await waitFor(() => expect(result.current.list.data?.items).toHaveLength(2))
  await waitFor(() => expect(result.current.pendingDetail.data?.payment.status).toBe('review'))
  await waitFor(() => expect(result.current.refundedDetail.data?.payment.status).toBe('review'))
  expect(result.current.list.isError).toBe(false)
})
