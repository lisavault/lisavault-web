import { describe, expect, it } from 'vitest'

import { MAX_REMEMBER_MINUTES, rememberMinutesFor } from './device-key'

/**
 * A refresh keeps the vault unlocked for the user's own idle time (decided
 * 2026-11-13) — never on a shared computer, never longer than 12 hours.
 */
describe('how long a refresh stays unlocked', () => {
  it('follows "Lock when idle"', () => {
    expect(rememberMinutesFor(30, false)).toBe(30)
    expect(rememberMinutesFor(15, false)).toBe(15)
  })
  it('defaults to 30 minutes when the setting is missing', () => {
    expect(rememberMinutesFor(undefined, false)).toBe(30)
  })
  it('"only when I close the tab" (0) is capped at 12 hours, not forever', () => {
    expect(rememberMinutesFor(0, false)).toBe(MAX_REMEMBER_MINUTES)
    expect(rememberMinutesFor(5000, false)).toBe(MAX_REMEMBER_MINUTES)
  })
  it('a shared or public computer never keeps the key — refresh always locks', () => {
    expect(rememberMinutesFor(30, true)).toBe(0)
    expect(rememberMinutesFor(0, true)).toBe(0)
  })
})
