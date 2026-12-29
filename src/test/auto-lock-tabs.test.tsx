// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'

import { useAutoLock } from '@/hooks/use-auto-lock'
import { useSessionStore } from '@/stores/session'

/**
 * Audit 2026-12-28. Each tab used to run its own idle timer, reset only by activity in that
 * tab — so an idle background tab hit its timeout and locked the tab being typed in (losing
 * the edit). And timers do not count system sleep, so a laptop closed for hours woke up
 * with a fresh idle window. Tabs now share activity and the wall clock decides.
 */

/** A minimal BroadcastChannel that delivers to every other instance with the same name. */
class FakeChannel {
  static all: FakeChannel[] = []
  onmessage: ((event: { data: unknown }) => void) | null = null
  name: string
  constructor(name: string) { this.name = name; FakeChannel.all.push(this) }
  listeners: Array<(event: { data: unknown }) => void> = []
  addEventListener(_type: string, fn: (event: { data: unknown }) => void) { this.listeners.push(fn) }
  postMessage(data: unknown) {
    for (const other of FakeChannel.all) {
      if (other === this || other.name !== this.name) continue
      other.onmessage?.({ data })
      for (const fn of other.listeners) fn({ data })
    }
  }
  close() { FakeChannel.all = FakeChannel.all.filter((c) => c !== this) }
}

const session0 = useSessionStore.getState()
let lock: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-28T10:00:00Z'))
  FakeChannel.all = []
  vi.stubGlobal('BroadcastChannel', FakeChannel)
  lock = vi.fn(async () => {})
  useSessionStore.setState({
    status: 'unlocked',
    profile: { id: 'u1', email: 'a@b.example', prefs: { autoLockMinutes: 1, lockOnHide: false } } as never,
    lock: lock as never,
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  useSessionStore.setState(session0, true)
})

describe('auto-lock across tabs', () => {
  it('one tab, idle past the timeout → locks', () => {
    renderHook(() => useAutoLock())
    act(() => { vi.advanceTimersByTime(61_000) })
    expect(lock).toHaveBeenCalledWith('idle')
  })

  it('🔴 activity in ANOTHER tab keeps this one unlocked', () => {
    renderHook(() => useAutoLock())
    const otherTab = new FakeChannel('lisavault-lock')
    // Someone types in the other tab every 30 s for two minutes.
    for (let i = 0; i < 4; i += 1) {
      act(() => { vi.advanceTimersByTime(30_000); otherTab.postMessage('activity') })
    }
    expect(lock).not.toHaveBeenCalled()
    // Then everyone stops: this tab locks one timeout later.
    act(() => { vi.advanceTimersByTime(61_000) })
    expect(lock).toHaveBeenCalledWith('idle')
  })

  it('this tab tells the others it is in use (throttled)', () => {
    renderHook(() => useAutoLock())
    const otherTab = new FakeChannel('lisavault-lock')
    const heard: unknown[] = []
    otherTab.onmessage = (e) => heard.push(e.data)
    act(() => { vi.advanceTimersByTime(11_000); window.dispatchEvent(new Event('keydown')) })
    act(() => { window.dispatchEvent(new Event('keydown')) }) // within 10 s: not repeated
    expect(heard.filter((d) => d === 'activity')).toHaveLength(1)
  })

  it('🔴 waking from a long sleep locks at once — the wall clock decides, not the paused timer', () => {
    renderHook(() => useAutoLock())
    // The lid was closed: two hours pass on the clock, but no timer ran.
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'))
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(lock).toHaveBeenCalledWith('idle')
  })

  it('another tab locking still locks this one', () => {
    renderHook(() => useAutoLock())
    const otherTab = new FakeChannel('lisavault-lock')
    act(() => { otherTab.postMessage('lock') })
    expect(lock).toHaveBeenCalledWith('manual', { broadcast: false })
  })
})

describe('lock and sign-out reach every tab (audit 2026-12-28)', () => {
  it('🔴 the Lock button (session.lock) announces the lock — not only the idle timer', async () => {
    vi.resetModules()
    const heard: unknown[] = []
    const listener = new FakeChannel('lisavault-lock')
    listener.onmessage = (e) => heard.push(e.data)
    const { useSessionStore: store } = await import('@/stores/session')
    store.setState({ status: 'unlocked' })
    await store.getState().lock('manual')
    expect(heard).toContain('lock')
    // Already locked: no second announcement (no ping-pong between tabs).
    await store.getState().lock('manual')
    expect(heard.filter((d) => d === 'lock')).toHaveLength(1)
  })

  it('🔴 sign-out in another tab signs this tab out, even while it is locked', async () => {
    vi.resetModules()
    const { useSessionStore: store } = await import('@/stores/session')
    store.setState({ status: 'locked', profile: { id: 'u1', email: 'a@b.example' } as never })
    const otherTab = new FakeChannel('lisavault-lock')
    otherTab.postMessage('signout')
    await vi.waitFor(() => expect(store.getState().status).toBe('signedOut'))
  })
})
