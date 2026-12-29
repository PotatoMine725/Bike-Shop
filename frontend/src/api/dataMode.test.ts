import { isMockApiEnabled } from '@/api/dataMode'

test('reads mock data mode flag from env value', () => {
  expect(isMockApiEnabled(undefined)).toBe(false)
  expect(isMockApiEnabled('false')).toBe(false)
  expect(isMockApiEnabled('true')).toBe(true)
  expect(isMockApiEnabled('1')).toBe(true)
})
