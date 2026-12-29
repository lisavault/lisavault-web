import { describe, expect, it } from 'vitest'

import { bytesToBase64, randomBytes } from '@/lib/crypto/encoding'
import { encryptBytes, importAesKey } from '@/lib/crypto/encstring'
import { describeWait, unwrapVaultKey, wrapVaultKeyFor } from './emergency'

/**
 * Emergency access key-wrapping.
 *
 * The property under test is the one the whole feature rests on: a vault key wrapped to
 * a contact's PUBLIC key comes back only through their PRIVATE key, and the wrapped blob
 * discloses nothing on its own. Everything else is presentation.
 */

/** A grantee: RSA keypair, with the private half wrapped under their own vault key. */
async function makeGrantee() {
  const vaultKey = await importAesKey(randomBytes(32))

  const pair = await crypto.subtle.generateKey(
    { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['encrypt', 'decrypt'],
  )
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey))
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))

  return {
    vaultKey,
    publicKey: bytesToBase64(spki),
    protectedPrivateKey: await encryptBytes(pkcs8, vaultKey),
  }
}

describe('wrapping a vault key to a trusted contact', () => {
  it('round-trips: only their private key opens it', async () => {
    const grantee = await makeGrantee()
    const grantorVaultKey = randomBytes(32)

    const wrapped = await wrapVaultKeyFor(grantorVaultKey, grantee.publicKey)
    const recovered = await unwrapVaultKey(wrapped, grantee.protectedPrivateKey, grantee.vaultKey)

    // The recovered key must actually decrypt the grantor's data — comparing bytes is
    // not possible (it is imported non-extractable), and would be a weaker check anyway.
    const secret = new TextEncoder().encode('a vault item')
    const asKey = await importAesKey(grantorVaultKey)
    const ciphertext = await encryptBytes(secret, asKey)

    const { decryptBytes } = await import('@/lib/crypto/encstring')
    expect(await decryptBytes(ciphertext, recovered)).toEqual(secret)
  })

  it('the wrapped blob reveals nothing about the key', async () => {
    const grantee = await makeGrantee()
    const vaultKey = randomBytes(32)
    const wrapped = await wrapVaultKeyFor(vaultKey, grantee.publicKey)

    // RSA-OAEP is randomised, so the same key wrapped twice must differ — otherwise the
    // server could tell that two contacts hold the same vault key.
    const again = await wrapVaultKeyFor(vaultKey, grantee.publicKey)
    expect(wrapped).not.toBe(again)

    expect(wrapped).not.toContain(bytesToBase64(vaultKey))
    // 2048-bit RSA output is exactly 256 bytes.
    expect(wrapped.length).toBeGreaterThan(300)
  })

  it('a different contact cannot open it', async () => {
    const intended = await makeGrantee()
    const other = await makeGrantee()
    const wrapped = await wrapVaultKeyFor(randomBytes(32), intended.publicKey)

    await expect(
      unwrapVaultKey(wrapped, other.protectedPrivateKey, other.vaultKey),
    ).rejects.toThrow(/could not be unwrapped/i)
  })

  it('a locked grantee cannot open it either', async () => {
    // Their private key is wrapped under THEIR vault key, so someone who has not
    // unlocked their own vault holds nothing useful.
    const grantee = await makeGrantee()
    const wrapped = await wrapVaultKeyFor(randomBytes(32), grantee.publicKey)
    const wrongKey = await importAesKey(randomBytes(32))

    await expect(
      unwrapVaultKey(wrapped, grantee.protectedPrivateKey, wrongKey),
    ).rejects.toThrow()
  })

  it('refuses a key that is not 32 bytes', async () => {
    const grantee = await makeGrantee()
    await expect(wrapVaultKeyFor(randomBytes(16), grantee.publicKey)).rejects.toThrow(/32 bytes/)
  })
})

describe('describeWait', () => {
  const inDays = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString()

  it.each([
    [inDays(3), /3 days/],
    [inDays(0.5), /tomorrow/],
  ])('describes a future date', (value, pattern) => {
    expect(describeWait(value)).toMatch(pattern)
  })

  it('says so once the period has passed', () => {
    expect(describeWait(new Date(Date.now() - 1000).toISOString())).toBe('available now')
  })

  it('is empty with no date rather than printing "Invalid Date"', () => {
    expect(describeWait(null)).toBe('')
  })
})
