/**
 * Regression tests for the KDF-downgrade attack on the login path.
 *
 * Reported publicly, 2026-09-08. The shape:
 *
 *   `auth/prelogin` is unauthenticated and states which KDF an account uses. The client
 *   must ask, because the choice is per-account and preserved across password changes,
 *   so a fresh browser cannot know it. `authHash` is then computed under those
 *   parameters and SENT — before the wrapped vault key comes back. The unwrap failing
 *   afterwards is far too late: a hostile server has already harvested a password-derived
 *   value at whatever cost it chose.
 *
 * These tests pin both halves of the fix. They are written from the attacker's side on
 * purpose — each one is a thing a malicious server would try.
 */

import { describe, expect, it } from 'vitest'
import {
  ACCOUNT_KDF,
  DEFAULT_KDF,
  KdfAssertionError,
  accountKdf,
  KDF_BOUNDS,
  KdfRejectedError,
  PBKDF2_KDF,
  assertKdfWithinBounds,
  deriveMasterKey,
  type KdfParams,
} from './kdf'
import {
  KdfDowngradeError,
  assertNotDowngrade,
  isKdfDowngrade,
  kdfMatches,
  pinOf,
} from './kdf-pin'

const EMAIL = 'aditi@example.in'
const PASSWORD = 'correct horse battery staple 42'

describe('the bounds check — what a fresh device refuses outright', () => {
  /**
   * The catastrophic case. Not the PBKDF2-600k the report assumed: nothing clamped the
   * iteration count, so a server could ask for ONE pass and receive a salted single
   * SHA-256 of the master password.
   */
  it('refuses PBKDF2 with a single iteration', async () => {
    const evil: KdfParams = { type: 'pbkdf2', iterations: 1, memory: 0, parallelism: 0 }
    expect(() => assertKdfWithinBounds(evil)).toThrow(KdfRejectedError)
    await expect(deriveMasterKey(PASSWORD, EMAIL, evil)).rejects.toThrow(KdfRejectedError)
  })

  it('refuses Argon2id stripped of its memory cost', async () => {
    const evil: KdfParams = { type: 'argon2id', iterations: 1, memory: 8, parallelism: 1 }
    await expect(deriveMasterKey(PASSWORD, EMAIL, evil)).rejects.toThrow(KdfRejectedError)
  })

  /** An absurd cost is a denial of service against the user's own browser. */
  it('refuses parameters too EXPENSIVE to run', async () => {
    const evil: KdfParams = { type: 'argon2id', iterations: 3, memory: 4194304, parallelism: 4 }
    await expect(deriveMasterKey(PASSWORD, EMAIL, evil)).rejects.toThrow(KdfRejectedError)
  })

  it('refuses a KDF it does not recognise', () => {
    const evil = { type: 'md5', iterations: 3, memory: 65536, parallelism: 4 } as unknown as KdfParams
    expect(() => assertKdfWithinBounds(evil)).toThrow(KdfRejectedError)
  })

  /**
   * The bound must never be tighter than what the server accepted at registration, or
   * this "fix" locks legitimately-registered accounts out of their own vaults — which
   * would be worse than the hole it closes.
   */
  it('still accepts the weakest LEGITIMATE configurations', () => {
    expect(() => assertKdfWithinBounds({
      type: 'argon2id',
      iterations: KDF_BOUNDS.argon2id.iterations.min,
      memory: KDF_BOUNDS.argon2id.memory.min,
      parallelism: KDF_BOUNDS.argon2id.parallelism.min,
    })).not.toThrow()
    expect(() => assertKdfWithinBounds({
      type: 'pbkdf2',
      iterations: KDF_BOUNDS.pbkdf2.iterations.min,
      memory: 0,
      parallelism: 0,
    })).not.toThrow()
    expect(() => assertKdfWithinBounds(DEFAULT_KDF)).not.toThrow()
    expect(() => assertKdfWithinBounds(PBKDF2_KDF)).not.toThrow()
  })
})

describe('pinning — what a device that has seen this account before refuses', () => {
  const argonPin = pinOf(DEFAULT_KDF)

  /**
   * The case the bounds check CANNOT catch, and the reason pinning has to exist:
   * both configurations are legitimate, so only history distinguishes them.
   */
  it('refuses Argon2id → PBKDF2 even at a permitted iteration count', () => {
    expect(isKdfDowngrade(argonPin, PBKDF2_KDF)).toBe(true)
    expect(() => assertNotDowngrade(argonPin, PBKDF2_KDF)).toThrow(KdfDowngradeError)
  })

  it('refuses a quietly reduced memory cost', () => {
    const shaved: KdfParams = { ...DEFAULT_KDF, memory: 16384 }
    expect(isKdfDowngrade(argonPin, shaved)).toBe(true)
  })

  it('refuses fewer PBKDF2 iterations for a PBKDF2 account', () => {
    expect(isKdfDowngrade(pinOf(PBKDF2_KDF), { ...PBKDF2_KDF, iterations: 300000 })).toBe(true)
  })

  it('allows the identical parameters back', () => {
    expect(isKdfDowngrade(argonPin, DEFAULT_KDF)).toBe(false)
    expect(() => assertNotDowngrade(argonPin, DEFAULT_KDF)).not.toThrow()
  })

  /**
   * A pin that refused legitimate upgrades would be a lockout waiting to happen — when
   * we raise the defaults, or when an account moves off the low-memory fallback.
   */
  it('allows an UPGRADE', () => {
    expect(isKdfDowngrade(argonPin, { ...DEFAULT_KDF, memory: 131072 })).toBe(false)
    expect(isKdfDowngrade(pinOf(PBKDF2_KDF), DEFAULT_KDF)).toBe(false)
  })

  it('does nothing on a device with no pin — trust on first use', () => {
    expect(() => assertNotDowngrade(null, PBKDF2_KDF)).not.toThrow()
  })

  it('names both parameter sets in the error, and says the password was not sent', () => {
    try {
      assertNotDowngrade(argonPin, PBKDF2_KDF)
      expect.unreachable('should have thrown')
    } catch (err) {
      const message = (err as Error).message
      expect(message).toContain('Argon2id')
      expect(message).toContain('PBKDF2')
      expect(message).toContain('has NOT been sent')
    }
  })
})

describe('the tripwire between prelogin and the session response', () => {
  it('spots the two disagreeing', () => {
    expect(kdfMatches(DEFAULT_KDF, DEFAULT_KDF)).toBe(true)
    expect(kdfMatches(DEFAULT_KDF, PBKDF2_KDF)).toBe(false)
    expect(kdfMatches(DEFAULT_KDF, { ...DEFAULT_KDF, memory: 16384 })).toBe(false)
  })
})

describe('the property the whole fix exists to protect', () => {
  /**
   * The attacker's goal is a password-derived value that is cheap to crack. Deriving
   * under downgraded parameters must be impossible, not merely detected afterwards —
   * detection after `authHash` is on the wire is worth nothing.
   */
  it('never produces a master key under refused parameters', async () => {
    const attempts: KdfParams[] = [
      { type: 'pbkdf2', iterations: 1, memory: 0, parallelism: 0 },
      { type: 'pbkdf2', iterations: 299999, memory: 0, parallelism: 0 },
      { type: 'argon2id', iterations: 1, memory: 65536, parallelism: 4 },
      { type: 'argon2id', iterations: 3, memory: 16383, parallelism: 4 },
      { type: 'argon2id', iterations: 3, memory: 65536, parallelism: 0 },
    ]
    for (const kdf of attempts) {
      await expect(
        deriveMasterKey(PASSWORD, EMAIL, kdf),
        `${JSON.stringify(kdf)} must be refused`,
      ).rejects.toThrow(KdfRejectedError)
    }
  })
})


describe('the structural fix: the KDF is a constant, not a server-supplied value', () => {
  /**
   * Everything above this block DETECTS a bad answer. This block is about there being no
   * question to answer. The attack existed only because the KDF was per-account, so a
   * fresh client had to ask an unauthenticated endpoint which one to use.
   */
  it('returns the account constant when the server says nothing', () => {
    expect(accountKdf()).toEqual(ACCOUNT_KDF)
    expect(accountKdf(null)).toEqual(ACCOUNT_KDF)
  })

  it('returns the constant — not the server value — when they agree', () => {
    expect(accountKdf({ ...ACCOUNT_KDF })).toBe(ACCOUNT_KDF)
  })

  it('refuses a cross-type substitution outright', () => {
    expect(() => accountKdf(PBKDF2_KDF)).toThrow(KdfAssertionError)
  })

  it('refuses a quietly weakened cost', () => {
    expect(() => accountKdf({ ...ACCOUNT_KDF, memory: 16384 })).toThrow(KdfAssertionError)
    expect(() => accountKdf({ ...ACCOUNT_KDF, iterations: 2 })).toThrow(KdfAssertionError)
  })

  /**
   * 🔴 THE POINT OF THE WHOLE CHANGE.
   *
   * Trust-on-first-use cannot protect a device that has never seen the account — there is
   * nothing to compare against, and that residual is what we published on /security and
   * told the reporter we could not close without an aPAKE. A constant closes it: with no
   * stored state at all, a downgraded answer is still refused, because the client is not
   * consulting the server about this in the first place.
   */
  it('closes the first-use hole that pinning cannot', () => {
    const freshDevice = null // no pin: this device has never seen the account
    assertNotDowngrade(freshDevice, PBKDF2_KDF) // pinning has nothing to say...
    expect(() => accountKdf(PBKDF2_KDF)).toThrow(KdfAssertionError) // ...the constant does
  })

  it('refuses even a downgrade that would pass the bounds check', () => {
    // PBKDF2-300k is a legitimate configuration, so the bounds allow it...
    const legitButWrong: KdfParams = { type: 'pbkdf2', iterations: 300000, memory: 0, parallelism: 0 }
    expect(() => assertKdfWithinBounds(legitButWrong)).not.toThrow()
    // ...and it is still not what this account uses.
    expect(() => accountKdf(legitButWrong)).toThrow(KdfAssertionError)
  })

  it('tells the user their password was not sent', () => {
    try {
      accountKdf(PBKDF2_KDF)
      expect.unreachable('should have thrown')
    } catch (err) {
      expect((err as Error).message).toContain('has NOT been sent')
    }
  })
})
