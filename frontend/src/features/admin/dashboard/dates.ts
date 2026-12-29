import type { DateRange } from './types'

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000
const BUSINESS_OFFSET_MS = 7 * 60 * 60 * 1000

export function getBusinessDate(now = new Date()): string {
  return new Date(now.getTime() + BUSINESS_OFFSET_MS).toISOString().slice(0, 10)
}

export function shiftDate(date: string, days: number): string {
  const midnight = Date.parse(`${date}T00:00:00Z`)
  return new Date(midnight + days * MILLISECONDS_PER_DAY).toISOString().slice(0, 10)
}

export function getDefaultDateRange(now = new Date()): DateRange {
  const to = getBusinessDate(now)
  return { from: shiftDate(to, -6), to }
}
