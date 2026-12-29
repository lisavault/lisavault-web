import { describe, expect, it } from 'vitest'

import { analyzeStrength } from '@/lib/security/strength'

/** Audit 2026-12-28: the meter showed raw zxcvbn keys ("anotherWord", "l33t") at sign-up. */
describe('password strength feedback', () => {
  it('🔴 is written in sentences, never raw translation keys', async () => {
    const result = await analyzeStrength('P@ssw0rd')
    const text = [...result.feedback, result.crackTime].filter(Boolean).join(' ')
    expect(text.length).toBeGreaterThan(0)
    expect(text).not.toMatch(/\b(anotherWord|l33t|useWords|commonPasswords|noNeed|capitalization)\b/)
    expect(text).toMatch(/\s/) // real sentences have spaces
  })
})
