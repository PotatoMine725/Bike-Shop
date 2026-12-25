import { beforeEach, describe, expect, it } from 'vitest'

import { useThemeStore } from '@/stores/themeStore'

describe('themeStore', () => {
  beforeEach(() => {
    window.localStorage.clear()
    useThemeStore.getState().setTheme('default')
  })

  it('defaults to default theme and applies data-store-theme attribute', () => {
    expect(useThemeStore.getState().theme).toBe('default')
    expect(document.documentElement.dataset.storeTheme).toBe('default')
  })

  it('toggles between default and light mode and persists to localStorage', () => {
    useThemeStore.getState().toggleTheme()
    expect(useThemeStore.getState().theme).toBe('light')
    expect(document.documentElement.dataset.storeTheme).toBe('light')
    expect(window.localStorage.getItem('bikeshop-store-theme')).toBe('light')

    useThemeStore.getState().toggleTheme()
    expect(useThemeStore.getState().theme).toBe('default')
    expect(document.documentElement.dataset.storeTheme).toBe('default')
    expect(window.localStorage.getItem('bikeshop-store-theme')).toBe('default')
  })
})
