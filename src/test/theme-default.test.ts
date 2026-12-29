// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useThemeStore } from '@/stores/theme'

/**
 * Decided 2026-12-05: until somebody picks light or dark, the theme follows the
 * device. Three places decide it on the web and all three must agree: the store, the
 * pre-boot script in index.html (which paints before React), and nothing else.
 */
const systemPrefers = (dark: boolean) => {
  vi.stubGlobal(
    'matchMedia',
    (query: string) => ({ matches: dark && query.includes('dark'), addEventListener() {}, removeEventListener() {} }),
  )
}

describe('theme default', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.classList.remove('dark')
    useThemeStore.setState({ theme: 'system' })
  })

  it('a first visit follows a dark device', () => {
    systemPrefers(true)
    const stop = useThemeStore.getState().init()
    expect(useThemeStore.getState().theme).toBe('system')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    stop()
  })

  it('a first visit follows a light device', () => {
    systemPrefers(false)
    const stop = useThemeStore.getState().init()
    expect(useThemeStore.getState().theme).toBe('system')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    stop()
  })

  it('an explicit choice wins over the device, and a junk stored value does not', () => {
    systemPrefers(true)
    localStorage.setItem('lisavault.theme', 'light')
    useThemeStore.getState().init()()
    expect(document.documentElement.classList.contains('dark')).toBe(false)

    localStorage.setItem('lisavault.theme', 'purple')
    useThemeStore.getState().init()()
    expect(useThemeStore.getState().theme).toBe('system')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('the pre-boot script in index.html follows the device too when nothing is stored', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8')
    expect(html).toContain('lisavault.theme')
    expect(html).toContain('prefers-color-scheme: dark')
  })
})
