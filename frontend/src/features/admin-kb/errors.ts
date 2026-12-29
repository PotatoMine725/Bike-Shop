import { ApiError } from '@/api/client'
import { messages } from '@/lib/messages'

/** Vietnamese text for a failed KB request; the backend codes are defined in spec CHAT-088. */
export function kbErrorMessage(error: unknown): string {
  const m = messages.adminKb
  if (error instanceof ApiError) {
    if (error.code === 'protected_document') return m.errorProtected
    if (error.code === 'managed_document') return m.errorManaged
    if (error.status === 403) return m.forbidden
    if (error.status === 404) return m.errorNotFound
    if (error.status === 422) return m.errorValidation
    if (error.isNetworkError) return error.message
  }
  return m.errorGeneric
}
