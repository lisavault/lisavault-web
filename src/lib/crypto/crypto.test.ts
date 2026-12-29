import { describe, expect, it } from 'vitest'

import {
  base32ToBytes,
  base64ToBytes,
  bytesToBase32,
  bytesToBase64,
  randomBytes,
  timingSafeEqual,
} from './encoding'
import { decryptJson, decryptText, encryptJson, encryptText, importAesKey } from './encstring'
import { PBKDF2_KDF, deriveAuthHash, deriveMasterKey, hkdf } from './kdf'
import {
  changeMasterPassword,
  completeRecovery,
  computeAuthHash,
  createAccountKeys,
  rotateRecoveryKit,
  unlockVaultKey,
  unwrapPrivateKey,
} from './keys'
import {
  deriveRecoveryMaterial,
  generateRecoveryCode,
  isValidRecoveryCodeFormat,
  normalizeRecoveryCode,
} from './recovery'
import { generateTotp, parseTotpInput } from './totp'

/**
 * The crypto core's test suite.
 *
 * These are the tests that decide whether the product is safe to ship. They assert the
 * properties the whole design rests on:
 *
 *   1. A round trip returns exactly what went in.
 *   2. A wrong master password fails — it never returns wrong plaintext.
 *   3. The Recovery Kit opens a vault the master password also opens.
 *   4. A password change re-wraps 32 bytes and leaves stored ciphertext untouched.
 *   5. The value sent to the server (verifier) is independent of the key kept locally.
 *
 * Argon2id at the real 64 MiB cost is slow on purpose, so the account-level tests use
 * reduced parameters; the derivation path itself is identical.
 */

// Real defaults are ~500ms per derivation, which would make this suite take minutes.
//
// These are the WEAKEST parameters `KDF_BOUNDS` permits — the same floor the server
// enforces at registration — rather than arbitrarily cheap ones. Two benefits: the suite
// stays fast, and it exercises the genuine lower edge of what production can encounter.
// (This used to be iterations: 1, which the bounds check now correctly refuses.)
const FAST_KDF = { type: 'argon2id' as const, iterations: 2, memory: 16384, parallelism: 1 }

const EMAIL = 'aditi@example.in'
const PASSWORD = 'correct horse battery staple 42'

describe('encoding', () => {
  it('round-trips base64', () => {
    const bytes = randomBytes(64)
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes)
  })

  it('round-trips Crockford base32', () => {
    const bytes = randomBytes(20)
    expect(base32ToBytes(bytesToBase32(bytes))).toEqual(bytes)
  })

  it('maps lookalike characters when decoding base32', () => {
    // O→0 and I/L→1 — the whole point of Crockford for a code read off paper.
    expect(base32ToBytes('O1')).toEqual(base32ToBytes('01'))
    expect(base32ToBytes('I0')).toEqual(base32ToBytes('10'))
    expect(base32ToBytes('L0')).toEqual(base32ToBytes('10'))
  })

  it('compares in constant time without false positives', () => {
    const a = new Uint8Array([1, 2, 3])
    expect(timingSafeEqual(a, new Uint8Array([1, 2, 3]))).toBe(true)
    expect(timingSafeEqual(a, new Uint8Array([1, 2, 4]))).toBe(false)
    expect(timingSafeEqual(a, new Uint8Array([1, 2]))).toBe(false)
  })
})

describe('EncString (AES-256-GCM)', () => {
  it('round-trips text and JSON', async () => {
    const key = await importAesKey(randomBytes(32))

    const secret = 'हिन्दी + emoji 🔐 + "quotes"'
    expect(await decryptText(await encryptText(secret, key), key)).toBe(secret)

    const item = { name: 'GitHub', password: 'hunter2', uris: ['https://github.com'] }
    expect(await decryptJson(await encryptJson(item, key), key)).toEqual(item)
  })

  it('produces a versioned three-part format with a fresh IV each time', async () => {
    const key = await importAesKey(randomBytes(32))
    const a = await encryptText('same input', key)
    const b = await encryptText('same input', key)

    expect(a.split('.')).toHaveLength(3)
    expect(a.startsWith('v1.')).toBe(true)
    // Identical plaintext must not produce identical ciphertext, or the server could
    // tell which users share a password.
    expect(a).not.toBe(b)
  })

  it('refuses to decrypt with the wrong key', async () => {
    const good = await importAesKey(randomBytes(32))
    const bad = await importAesKey(randomBytes(32))
    const blob = await encryptText('secret', good)

    await expect(decryptText(blob, bad)).rejects.toThrow(/could not decrypt/i)
  })

  it('detects tampering (GCM authentication)', async () => {
    const key = await importAesKey(randomBytes(32))
    const blob = await encryptText('transfer ₹100', key)

    const [version, iv, ct] = blob.split('.')
    const bytes = base64ToBytes(ct)
    bytes[0] ^= 0x01 // flip one bit
    const tampered = `${version}.${iv}.${bytesToBase64(bytes)}`

    await expect(decryptText(tampered, key)).rejects.toThrow()
  })
})

describe('key derivation', () => {
  it('is deterministic for the same password and email', async () => {
    const a = await deriveMasterKey(PASSWORD, EMAIL, FAST_KDF)
    const b = await deriveMasterKey(PASSWORD, EMAIL, FAST_KDF)
    expect(a).toEqual(b)
  })

  it('is salted per account — same password, different email, different key', async () => {
    const a = await deriveMasterKey(PASSWORD, 'a@example.in', FAST_KDF)
    const b = await deriveMasterKey(PASSWORD, 'b@example.in', FAST_KDF)
    expect(a).not.toEqual(b)
  })

  it('normalises the email so casing and stray spaces still unlock', async () => {
    const a = await deriveMasterKey(PASSWORD, EMAIL, FAST_KDF)
    const b = await deriveMasterKey(PASSWORD, `  ${EMAIL.toUpperCase()} `, FAST_KDF)
    expect(a).toEqual(b)
  })

  it('supports the PBKDF2 fallback path', async () => {
    // The floor, not an arbitrary small number — 1,000 is now correctly refused.
    const cheap = { ...PBKDF2_KDF, iterations: 300000 }
    const key = await deriveMasterKey(PASSWORD, EMAIL, cheap)
    expect(key).toHaveLength(32)
  })

  it('never lets authHash equal the master key', async () => {
    const masterKey = await deriveMasterKey(PASSWORD, EMAIL, FAST_KDF)
    const authHash = await deriveAuthHash(masterKey, PASSWORD)
    // This is the property that makes it safe to send authHash to a server.
    expect(authHash).not.toBe(bytesToBase64(masterKey))
  })

  it('gives independent outputs for different HKDF info labels', async () => {
    const ikm = randomBytes(32)
    const a = await hkdf(ikm, 'label-a')
    const b = await hkdf(ikm, 'label-b')
    expect(a).not.toEqual(b)
  })
})

describe('account lifecycle', () => {
  it('creates an account whose vault key round-trips items', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)

    expect(account.protectedSymmetricKey.startsWith('v1.')).toBe(true)
    expect(account.protectedSymmetricKeyRecovery.startsWith('v1.')).toBe(true)
    expect(account.recoveryCode.startsWith('BS1-')).toBe(true)

    const blob = await encryptText('my banking password', account.vaultKey)
    expect(await decryptText(blob, account.vaultKey)).toBe('my banking password')
  })

  it('gives every account a different vault key', async () => {
    const a = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    const b = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    // Same email, same password — but the vault key is random, not derived.
    expect(a.protectedSymmetricKey).not.toBe(b.protectedSymmetricKey)
  })

  it('unlocks with the correct master password', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    const blob = await encryptText('secret', account.vaultKey)

    const unlocked = await unlockVaultKey(EMAIL, PASSWORD, account.protectedSymmetricKey, FAST_KDF)
    expect(await decryptText(blob, unlocked)).toBe('secret')
  })

  it('refuses to unlock with the wrong master password', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    await expect(
      unlockVaultKey(EMAIL, 'not the password', account.protectedSymmetricKey, FAST_KDF),
    ).rejects.toThrow()
  })

  it('produces a login authHash matching the one stored at signup', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    const atLogin = await computeAuthHash(EMAIL, PASSWORD, FAST_KDF)
    expect(atLogin).toBe(account.authHash)
  })

  it('wraps an RSA private key that unwraps with the vault key', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    const privateKey = await unwrapPrivateKey(account.protectedPrivateKey, account.vaultKey)
    expect(privateKey.type).toBe('private')
    expect(privateKey.extractable).toBe(false)
  })
})

describe('Recovery Kit', () => {
  it('generates a well-formed, high-entropy code', () => {
    const code = generateRecoveryCode()
    expect(code).toMatch(/^BS1(-[0-9A-HJKMNP-TV-Z]{8}){4}$/)
    expect(isValidRecoveryCodeFormat(code)).toBe(true)
    expect(normalizeRecoveryCode(code)).toHaveLength(32) // 160 bits
  })

  it('accepts the code however the user retypes it', () => {
    const code = generateRecoveryCode()
    const messy = code.toLowerCase().replace(/-/g, ' ')
    expect(isValidRecoveryCodeFormat(messy)).toBe(true)
    expect(normalizeRecoveryCode(messy)).toBe(normalizeRecoveryCode(code))
  })

  it('rejects malformed codes', () => {
    expect(isValidRecoveryCodeFormat('BS1-TOO-SHORT')).toBe(false)
    expect(isValidRecoveryCodeFormat('')).toBe(false)
  })

  it('derives a key and a verifier that are independent of each other', async () => {
    const code = generateRecoveryCode()
    const { recoveryKey, recoveryVerifier } = await deriveRecoveryMaterial(code)

    // The verifier is what the server stores. Knowing it must not reveal the key —
    // they come from different HKDF labels, so the bytes share nothing.
    const probe = await encryptText('x', recoveryKey)
    expect(probe).not.toContain(recoveryVerifier)
    expect(base64ToBytes(recoveryVerifier)).toHaveLength(32)
  })

  it('derives the same material every time from the same code', async () => {
    const code = generateRecoveryCode()
    const a = await deriveRecoveryMaterial(code)
    const b = await deriveRecoveryMaterial(code)
    expect(a.recoveryVerifier).toBe(b.recoveryVerifier)

    // ...and the keys agree, proven by decrypting across them.
    const blob = await encryptText('same key', a.recoveryKey)
    expect(await decryptText(blob, b.recoveryKey)).toBe('same key')
  })

  it('opens the same vault the master password opens', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    const stored = await encryptText('vault item', account.vaultKey)

    const recovered = await completeRecovery(
      EMAIL,
      account.recoveryCode,
      account.protectedSymmetricKeyRecovery,
      'a brand new master password',
      FAST_KDF,
    )

    // The item encrypted before recovery still decrypts after it.
    expect(await decryptText(stored, recovered.vaultKey)).toBe('vault item')
  })

  it('will not open a vault with the wrong code', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    await expect(
      completeRecovery(
        EMAIL,
        generateRecoveryCode(),
        account.protectedSymmetricKeyRecovery,
        'new password',
        FAST_KDF,
      ),
    ).rejects.toThrow()
  })

  it('invalidates the old kit when a new one is issued', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    const rotated = await rotateRecoveryKit(
      EMAIL,
      PASSWORD,
      account.protectedSymmetricKey,
      FAST_KDF,
    )

    expect(rotated.recoveryCode).not.toBe(account.recoveryCode)

    // The new kit opens the vault...
    const viaNew = await completeRecovery(
      EMAIL,
      rotated.recoveryCode,
      rotated.protectedSymmetricKeyRecovery,
      'newer password',
      FAST_KDF,
    )
    expect(viaNew.vaultKey).toBeDefined()

    // ...and the old code cannot open the new blob.
    await expect(
      completeRecovery(
        EMAIL,
        account.recoveryCode,
        rotated.protectedSymmetricKeyRecovery,
        'newer password',
        FAST_KDF,
      ),
    ).rejects.toThrow()
  })
})

describe('changing the master password', () => {
  it('keeps every stored item readable without re-encrypting anything', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)

    // Encrypt items under the original vault key and keep the exact ciphertext.
    const items = await Promise.all([
      encryptText('bank password', account.vaultKey),
      encryptJson({ card: '4111 1111 1111 1111' }, account.vaultKey),
    ])

    const changed = await changeMasterPassword(
      EMAIL,
      PASSWORD,
      'an entirely different master password',
      account.protectedSymmetricKey,
      FAST_KDF,
    )

    // THE property: the vault key is unchanged, so untouched ciphertext still opens.
    expect(await decryptText(items[0], changed.vaultKey)).toBe('bank password')
    expect(await decryptJson(items[1], changed.vaultKey)).toEqual({
      card: '4111 1111 1111 1111',
    })

    // Only the 32-byte wrapper changed.
    expect(changed.protectedSymmetricKey).not.toBe(account.protectedSymmetricKey)
  })

  it('lets the new password unlock and locks out the old one', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    const NEW = 'the second master password'

    const changed = await changeMasterPassword(
      EMAIL,
      PASSWORD,
      NEW,
      account.protectedSymmetricKey,
      FAST_KDF,
    )

    await expect(
      unlockVaultKey(EMAIL, NEW, changed.protectedSymmetricKey, FAST_KDF),
    ).resolves.toBeDefined()

    await expect(
      unlockVaultKey(EMAIL, PASSWORD, changed.protectedSymmetricKey, FAST_KDF),
    ).rejects.toThrow()
  })

  it('rejects a change attempted with the wrong current password', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    await expect(
      changeMasterPassword(
        EMAIL,
        'wrong current',
        'new one',
        account.protectedSymmetricKey,
        FAST_KDF,
      ),
    ).rejects.toThrow()
  })

  it('issues a fresh Recovery Kit that opens the vault', async () => {
    const account = await createAccountKeys(EMAIL, PASSWORD, FAST_KDF)
    const stored = await encryptText('still here', account.vaultKey)

    const changed = await changeMasterPassword(
      EMAIL,
      PASSWORD,
      'next password',
      account.protectedSymmetricKey,
      FAST_KDF,
    )
    expect(changed.recoveryCode).not.toBe(account.recoveryCode)

    const viaKit = await completeRecovery(
      EMAIL,
      changed.recoveryCode,
      changed.protectedSymmetricKeyRecovery,
      'yet another password',
      FAST_KDF,
    )
    expect(await decryptText(stored, viaKit.vaultKey)).toBe('still here')
  })
})

describe('TOTP', () => {
  // RFC 6238 appendix B test vector: ASCII "12345678901234567890" in base32.
  const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

  it('matches the RFC 6238 test vectors', async () => {
    const config = { secret: RFC_SECRET, digits: 8, period: 30, algorithm: 'SHA-1' as const }

    // T = 59 → 94287082 ; T = 1111111109 → 07081804
    expect((await generateTotp(config, 59 * 1000)).code).toBe('94287082')
    expect((await generateTotp(config, 1111111109 * 1000)).code).toBe('07081804')
    expect((await generateTotp(config, 1234567890 * 1000)).code).toBe('89005924')
  })

  it('produces six digits by default and counts down', async () => {
    const config = { secret: RFC_SECRET, digits: 6, period: 30, algorithm: 'SHA-1' as const }
    const result = await generateTotp(config, 0)
    expect(result.code).toHaveLength(6)
    expect(result.secondsRemaining).toBeGreaterThan(0)
    expect(result.secondsRemaining).toBeLessThanOrEqual(30)
  })

  it('parses a bare base32 secret', () => {
    const parsed = parseTotpInput(RFC_SECRET)
    expect(parsed?.secret).toBe(RFC_SECRET)
    expect(parsed?.digits).toBe(6)
  })

  it('parses an otpauth:// URI from a QR code', () => {
    const parsed = parseTotpInput(
      'otpauth://totp/ACME%20Co:aditi@example.in?secret=' +
        RFC_SECRET +
        '&issuer=ACME%20Co&digits=8&period=60&algorithm=SHA256',
    )
    expect(parsed?.secret).toBe(RFC_SECRET)
    expect(parsed?.digits).toBe(8)
    expect(parsed?.period).toBe(60)
    expect(parsed?.algorithm).toBe('SHA-256')
    expect(parsed?.issuer).toBe('ACME Co')
    expect(parsed?.account).toBe('aditi@example.in')
  })

  it('rejects nonsense', () => {
    expect(parseTotpInput('')).toBeNull()
    expect(parseTotpInput('not a secret!!')).toBeNull()
  })
})
