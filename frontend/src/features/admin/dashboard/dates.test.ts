import { getDefaultDateRange } from './dates'

test('defaults to seven inclusive dates in the business timezone', () => {
  expect(getDefaultDateRange(new Date('2026-12-18T16:59:59Z'))).toEqual({
    from: '2026-12-12',
    to: '2026-12-18',
  })
  expect(getDefaultDateRange(new Date('2026-12-18T17:00:00Z'))).toEqual({
    from: '2026-12-13',
    to: '2026-12-19',
  })
})

test('handles a default range crossing a year boundary', () => {
  expect(getDefaultDateRange(new Date('2027-01-02T17:30:00Z'))).toEqual({
    from: '2026-12-28',
    to: '2027-01-03',
  })
})
