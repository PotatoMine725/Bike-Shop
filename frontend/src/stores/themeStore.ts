import { create } from 'zustand'

export type StoreTheme = 'default' | 'light'

const THEME_STORAGE_KEY = 'bikeshop-store-theme'

function readInitialTheme(): StoreTheme {
  if (typeof window === 'undefined') return 'default'
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'light' || saved === 'default') return saved
  } catch {
    // Storage may be unavailable in restricted contexts
  }
  return 'default'
}

export function applyThemeToDocument(theme: StoreTheme): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.storeTheme = theme
}

interface ThemeState {
  theme: StoreTheme
  setTheme: (theme: StoreTheme) => void
  toggleTheme: () => void
}

const initialTheme = readInitialTheme()
applyThemeToDocument(initialTheme)

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: initialTheme,
  setTheme: (theme) => {
    applyThemeToDocument(theme)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Ignore storage write errors
    }
    set({ theme })
  },
  toggleTheme: () => {
    const next: StoreTheme = get().theme === 'light' ? 'default' : 'light'
    get().setTheme(next)
  },
}))
