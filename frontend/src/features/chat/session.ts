export const SESSION_KEY = 'bikeshop.chat.session'

export const storedSessionId = (): string | null => localStorage.getItem(SESSION_KEY)
export const storeSessionId = (id: string): void => localStorage.setItem(SESSION_KEY, id)

/** Call on logout so the next visitor of this browser starts a fresh session (CHAT-107). */
export const clearStoredChatSession = (): void => localStorage.removeItem(SESSION_KEY)
