import { describe, expect, it } from 'vitest'

import { bytesToBase64, randomBytes } from '@/lib/crypto/encoding'
import { decryptText, encryptBytes, encryptText, importAesKey } from '@/lib/crypto/encstring'
import {
  createCollectionKey,
  reWrapCollectionKey,
  rotateKeyFor,
  unwrapCollectionKey,
  wrapCollectionKeyFor,
  wrapForMembers,
} from './collections'

/**
 * Shared-collection keys.
 *
 * The properties that matter: a collection key reaches a member only through their own
 * private key; the same key opens the same items for everybody who has it; and rotating
 * produces a genuinely different key, because that is the only thing that revokes what a
 * departed member already saw.
 */

async function makeMember() {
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

describe('a collection key reaches its members', () => {
  it('round-trips to one member and opens their items', async () => {
    const alice = await makeMember()
    const { raw, key } = await createCollectionKey()

    const name = await encryptText('Household', key)
    const wrapped = await wrapCollectionKeyFor(raw, alice.publicKey)

    const opened = await unwrapCollectionKey(wrapped, alice.protectedPrivateKey, alice.vaultKey)
    expect(await decryptText(name, opened)).toBe('Household')
  })

  it('two members open the SAME collection with their own separate keys', async () => {
    const alice = await makeMember()
    const bob = await makeMember()
    const { raw, key } = await createCollectionKey()

    const item = await encryptText('the wifi password', key)
    const forAlice = await wrapCollectionKeyFor(raw, alice.publicKey)
    const forBob = await wrapCollectionKeyFor(raw, bob.publicKey)

    // Different blobs — RSA-OAEP is randomised and the recipients differ.
    expect(forAlice).not.toBe(forBob)

    const aliceKey = await unwrapCollectionKey(forAlice, alice.protectedPrivateKey, alice.vaultKey)
    const bobKey = await unwrapCollectionKey(forBob, bob.protectedPrivateKey, bob.vaultKey)
    expect(await decryptText(item, aliceKey)).toBe('the wifi password')
    expect(await decryptText(item, bobKey)).toBe('the wifi password')
  })

  it('a non-member cannot open it', async () => {
    const alice = await makeMember()
    const outsider = await makeMember()
    const { raw } = await createCollectionKey()
    const forAlice = await wrapCollectionKeyFor(raw, alice.publicKey)

    await expect(
      unwrapCollectionKey(forAlice, outsider.protectedPrivateKey, outsider.vaultKey),
    ).rejects.toThrow(/could not be unwrapped/i)
  })

  it('a personal vault key does NOT open a shared item', async () => {
    // The mistake this guards against is reaching for the vault key in the store when
    // an item has a collectionId. GCM makes it fail loudly rather than silently.
    const alice = await makeMember()
    const { key } = await createCollectionKey()
    const item = await encryptText('shared', key)

    await expect(decryptText(item, alice.vaultKey)).rejects.toThrow()
  })
})

describe('re-wrapping for a new member', () => {
  it('turns my copy into theirs without either of us seeing the other’s', async () => {
    const alice = await makeMember()
    const bob = await makeMember()
    const { raw, key } = await createCollectionKey()

    const item = await encryptText('shared item', key)
    const forAlice = await wrapCollectionKeyFor(raw, alice.publicKey)

    const forBob = await reWrapCollectionKey(
      forAlice, alice.protectedPrivateKey, alice.vaultKey, bob.publicKey,
    )
    const bobKey = await unwrapCollectionKey(forBob, bob.protectedPrivateKey, bob.vaultKey)
    expect(await decryptText(item, bobKey)).toBe('shared item')
  })
})

describe('wrapping for several members', () => {
  it('reports members it could not wrap for rather than failing the lot', async () => {
    const alice = await makeMember()
    const { raw } = await createCollectionKey()

    const { keys, skipped } = await wrapForMembers(raw, [
      { userId: 'alice', publicKey: alice.publicKey },
      { userId: 'keyless', publicKey: null },
      { userId: null, publicKey: 'irrelevant' },
    ])

    expect(keys).toHaveLength(1)
    expect(keys[0].userId).toBe('alice')
    // A member without a keypair must not block the other five from getting access.
    expect(skipped).toEqual(['keyless'])
  })
})

describe('rotation', () => {
  it('produces a genuinely different key — old ciphertext must not open', async () => {
    const alice = await makeMember()
    const original = await createCollectionKey()
    const underOldKey = await encryptText('secret', original.key)

    const rotated = await rotateKeyFor([{ userId: 'alice', publicKey: alice.publicKey }])

    // This is the entire point of rotating: what the departed member holds stops working.
    await expect(decryptText(underOldKey, rotated.key)).rejects.toThrow()

    const reEncrypted = await encryptText('secret', rotated.key)
    const aliceKey = await unwrapCollectionKey(
      rotated.keys[0].encryptedKey, alice.protectedPrivateKey, alice.vaultKey,
    )
    expect(await decryptText(reEncrypted, aliceKey)).toBe('secret')
  })

  it('refuses to rotate when nobody can be wrapped, rather than orphaning the collection', async () => {
    await expect(rotateKeyFor([{ userId: 'nokey', publicKey: null }]))
      .rejects.toThrow(/could not wrap/i)
  })
})
