/**
 * @vitest-environment jsdom
 *
 * "Lock when I switch away" is OFF for new users (decided 2026-11-13). A new account has
 * no stored choice, so this pins what a missing value means: switching tabs must NOT lock.
 * The second case proves the test can fail — with the setting on, switching away does lock.
 */
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useAutoLock } from '@/hooks/use-auto-lock'
import { useSessionStore } from '@/stores/session'

const setHidden = () => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
}

const initial = useSessionStore.getState()
afterEach(() => {
  useSessionStore.setState(initial, true)
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
})

function unlockedWith(prefs: Record<string, unknown> | undefined) {
  const lock = vi.fn(async () => {})
  useSessionStore.setState({
    status: 'unlocked',
    profile: (prefs === undefined ? {} : { prefs }) as never,
    lock,
  })
  return lock
}

describe('lock when I switch away — default', () => {
  it('a new account (no saved preference) does not lock when the tab is hidden', () => {
    const lock = unlockedWith(undefined)
    renderHook(() => useAutoLock())
    setHidden()
    expect(lock).not.toHaveBeenCalled()
  })

  it('an account with the server default (off) does not lock either', () => {
    const lock = unlockedWith({ autoLockMinutes: 15, lockOnHide: false })
    renderHook(() => useAutoLock())
    setHidden()
    expect(lock).not.toHaveBeenCalled()
  })

  it('a new account locks after 30 minutes idle — not at 15', () => {
    vi.useFakeTimers()
    try {
      const lock = unlockedWith(undefined)
      renderHook(() => useAutoLock())
      vi.advanceTimersByTime(29 * 60 * 1000)
      expect(lock).not.toHaveBeenCalled()
      vi.advanceTimersByTime(61 * 1000)
      expect(lock).toHaveBeenCalledWith('idle')
    } finally {
      vi.useRealTimers()
    }
  })

  it('turning it on still locks on switch-away', () => {
    const lock = unlockedWith({ autoLockMinutes: 15, lockOnHide: true })
    renderHook(() => useAutoLock())
    setHidden()
    expect(lock).toHaveBeenCalledWith('hidden')
  })
})
