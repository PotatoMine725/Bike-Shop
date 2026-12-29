import { formatVnd } from '@/lib/format'

test('formats integer VND amounts with Vietnamese grouping and currency symbol', () => {
  expect(formatVnd(0)).toBe('0 ₫')
  expect(formatVnd(38_500_000)).toBe('38.500.000 ₫')
  expect(formatVnd(150_000)).toBe('150.000 ₫')
})
