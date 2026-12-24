import { resetDemoOrders } from './mock'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { getMockAdminOrder, getMockAdminOrders, changeMockOrderStatus } from './mock'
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
})

beforeEach(() => resetDemoOrders())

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

test('does not query or mutate fixture data outside development', async () => {
  vi.stubEnv('DEV', false)
  const { wrapper } = setup()
  const { result } = renderHook(
    () => ({
      list: useAdminOrders(defaultOrderQuery),
      detail: useAdminOrder(2),
      actions: useAdminOrderActions(),
    }),
    { wrapper },
  )
  expect(result.current.list.source).toBe('unavailable')
  expect(result.current.detail.source).toBe('unavailable')
  expect(result.current.list.fetchStatus).toBe('idle')
  await act(async () => {
    await expect(
      result.current.actions.mutateAsync({ kind: 'status', id: 2, status: 'shipping' }),
    ).rejects.toThrow()
  })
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
