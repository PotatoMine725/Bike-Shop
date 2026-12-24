export function isMockApiEnabled(
  raw: string | undefined = import.meta.env.VITE_USE_MOCK_API as string | undefined,
): boolean {
  if (!raw) return false
  const normalized = raw.trim().toLowerCase()
  return normalized === 'true' || normalized === '1'
}
