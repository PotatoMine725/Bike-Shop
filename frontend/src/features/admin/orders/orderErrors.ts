import { messages } from '@/lib/messages'

export function isOrderConflict(error: unknown) {
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 409
}

export function isProviderError(error: unknown) {
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 502
}

export function orderErrorMessage(error: unknown) {
  const m = messages.adminOrderManagement
  if (isOrderConflict(error)) return m.statusConflict
  if (isProviderError(error)) return m.providerError
  return m.actionError
}
