import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PASSPHRASE_OPTIONS,
  DEFAULT_PASSWORD_OPTIONS,
  generatePassphrase,
  generatePassword,
  generateUsername,
  passphraseEntropy,
  passwordEntropy,
} from './generator'
import { EFF_WORDLIST } from './wordlist'

/**
 * Generator tests.
 *
 * These did not exist, and their absence let a hang ship: `pickIndex` drew a single
 * byte and rejected everything for any bound above 256, so drawing from the 7,776-word
 * list looped forever and froze the tab the moment the generator opened. Every test
 * below completes in milliseconds — a regression of that class shows up as a timeout.
 */

describe('pickIndex bounds (the freeze regression)', () => {
  it('generates a passphrase from the full 7,776-word list without hanging', () => {
    // The exact call that used to spin forever. A default vitest timeout is the assertion.
    const phrase = generatePassphrase(DEFAULT_PASSPHRASE_OPTIONS)
    expect(phrase.split('-')).toHaveLength(DEFAULT_PASSPHRASE_OPTIONS.words)
  })

  it('draws every word from the real list', () => {
    const phrase = generatePassphrase({
      words: 6,
      separator: ' ',
      capitalize: false,
      includeNumber: false,
    })
    for (const word of phrase.split(' ')) {
      expect(EFF_WORDLIST).toContain(word)
    }
  })

  it('generates word-based usernames (also bound > 256)', () => {
    expect(generateUsername('word').length).toBeGreaterThan(3)
    expect(generateUsername('random')).toHaveLength(10)
  })

  it('covers the whole index range, not just the first 256 entries', () => {
    // The old single-byte draw could only ever have reached indices 0–255.
    const seen = new Set<string>()
    for (let i = 0; i < 400; i += 1) {
      for (const word of generatePassphrase({
        words: 5,
        separator: ' ',
        capitalize: false,
        includeNumber: false,
      }).split(' ')) {
        seen.add(word)
      }
    }
    const highIndexHits = [...seen].filter((word) => EFF_WORDLIST.indexOf(word) > 256)
    expect(highIndexHits.length).toBeGreaterThan(0)
  })
})

describe('generatePassword', () => {
  it('respects the requested length', () => {
    for (const length of [8, 20, 64]) {
      expect(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length })).toHaveLength(length)
    }
  })

  it('honours the selected character sets', () => {
    const digitsOnly = generatePassword({
      ...DEFAULT_PASSWORD_OPTIONS,
      length: 40,
      uppercase: false,
      lowercase: false,
      symbols: false,
      numbers: true,
    })
    expect(digitsOnly).toMatch(/^\d{40}$/)
  })

  it('includes at least one of each set when requireEach is on', () => {
    for (let i = 0; i < 40; i += 1) {
      const password = generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 8, requireEach: true })
      expect(password).toMatch(/[A-Z]/)
      expect(password).toMatch(/[a-z]/)
      expect(password).toMatch(/\d/)
      expect(password).toMatch(/[^A-Za-z0-9]/)
    }
  })

  it('omits look-alike characters when asked', () => {
    for (let i = 0; i < 30; i += 1) {
      expect(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 48, avoidAmbiguous: true }))
        .not.toMatch(/[lI1O0]/)
    }
  })

  it('never returns an empty string even with every set disabled', () => {
    // A half-configured UI must still produce something safe.
    const password = generatePassword({
      ...DEFAULT_PASSWORD_OPTIONS,
      uppercase: false,
      lowercase: false,
      numbers: false,
      symbols: false,
    })
    expect(password.length).toBeGreaterThanOrEqual(4)
  })

  it('does not repeat itself', () => {
    const generated = new Set(
      Array.from({ length: 200 }, () => generatePassword(DEFAULT_PASSWORD_OPTIONS)),
    )
    expect(generated.size).toBe(200)
  })

  it('is not biased toward the start of the alphabet', () => {
    // The property the rejection sampling exists to provide. Over a large sample the
    // first and last characters of the alphabet should appear at comparable rates.
    const counts = new Map<string, number>()
    for (let i = 0; i < 300; i += 1) {
      for (const char of generatePassword({
        ...DEFAULT_PASSWORD_OPTIONS,
        length: 32,
        uppercase: false,
        numbers: false,
        symbols: false,
        requireEach: false,
      })) {
        counts.set(char, (counts.get(char) ?? 0) + 1)
      }
    }
    const a = counts.get('a') ?? 0
    const z = counts.get('z') ?? 0
    expect(a).toBeGreaterThan(0)
    expect(z).toBeGreaterThan(0)
    // Generous bound — this catches gross bias, not statistical noise.
    expect(Math.max(a, z) / Math.min(a, z)).toBeLessThan(2)
  })
})

describe('generatePassphrase', () => {
  it('applies separator, capitalisation and the optional digit', () => {
    const phrase = generatePassphrase({
      words: 4,
      separator: '.',
      capitalize: true,
      includeNumber: true,
    })
    const parts = phrase.split('.')
    expect(parts).toHaveLength(4)
    for (const part of parts) expect(part[0]).toBe(part[0].toUpperCase())
    expect(phrase).toMatch(/\d/)
  })

  it('enforces a sensible minimum word count', () => {
    expect(generatePassphrase({ ...DEFAULT_PASSPHRASE_OPTIONS, words: 1 }).split('-').length)
      .toBeGreaterThanOrEqual(3)
  })
})

describe('entropy figures', () => {
  it('reports the real search space for passwords', () => {
    // 20 chars over 26+26+10+23 = 85 symbols → 20 * log2(85) ≈ 128 bits
    expect(passwordEntropy(DEFAULT_PASSWORD_OPTIONS)).toBeGreaterThan(120)
  })

  it('reports ~12.9 bits per passphrase word', () => {
    const five = passphraseEntropy({ ...DEFAULT_PASSPHRASE_OPTIONS, words: 5, includeNumber: false })
    expect(five).toBeGreaterThanOrEqual(64)
    expect(five).toBeLessThanOrEqual(65)
  })
})
