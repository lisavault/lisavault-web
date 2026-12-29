import { create } from 'zustand'

/**
 * Theme.
 *
 * Persisted in localStorage (a colour preference is not a secret) and applied by
 * toggling `.dark` on <html>, which is what the design tokens in index.css key off.
 *
 * "system" follows the OS and keeps following it — the media query stays subscribed
 * rather than being read once at startup.
 */

export type Theme = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'lisavault.theme'

const prefersDark = (): boolean =>
  window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false

const applyTheme = (theme: Theme): void => {
  const dark = theme === 'dark' || (theme === 'system' && prefersDark())
  document.documentElement.classList.toggle('dark', dark)
}

const readStored = (): Theme => {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'light' || value === 'dark' || value === 'system' ? value : 'system'
  } catch {
    return 'system'
  }
}

interface ThemeState {
  theme: Theme
  setTheme: (theme: Theme) => void
  init: () => () => void
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: 'system',

  setTheme: (theme) => {
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // Storage blocked — the choice just won't survive a reload.
    }
    applyTheme(theme)
    set({ theme })
  },

  /** Called once at startup. Returns a cleanup for the OS-preference listener. */
  init: () => {
    const stored = readStored()
    applyTheme(stored)
    set({ theme: stored })

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (get().theme === 'system') applyTheme('system')
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  },
}))
