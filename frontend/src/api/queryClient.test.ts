import { ApiError } from '@/api/client'
import { createQueryClient } from '@/api/queryClient'

test('does not retry 4xx ApiError and retries once for 5xx or network errors', () => {
  const queryClient = createQueryClient()
  const retry = queryClient.getDefaultOptions().queries?.retry

  expect(typeof retry).toBe('function')
  if (typeof retry !== 'function') return

  expect(retry(0, new ApiError('Unauthorized', 401, 'unauthorized'))).toBe(false)
  expect(retry(0, new ApiError('Not found', 404, 'not_found'))).toBe(false)
  expect(retry(0, new ApiError('Server error', 500, 'server_error'))).toBe(true)
  expect(retry(1, new ApiError('Server error', 500, 'server_error'))).toBe(false)
  expect(retry(0, new ApiError('Network error', 0, 'network_error', true))).toBe(true)
  expect(retry(1, new ApiError('Network error', 0, 'network_error', true))).toBe(false)
})
