import { describe, expect, it } from 'vitest'

import { base64ToBytes, randomBytes } from './encoding'
import { importAesKey } from './encstring'
import { createAccountKeys } from './keys'
import { generatePqKeyPair, isPqWrap, unwrapPqKeyBytes, WRITE_PQ_WRAP, wrapKeyToPq } from './pq-wrap'
import { unwrapKeyBytesWith, wrapKeyTo } from './rsa-wrap'
import { ACCOUNT_KDF } from './kdf'

const vaultKey = () => importAesKey(randomBytes(32))

describe('post-quantum key wrapping (X-Wing)', () => {
  it('round-trips a 256-bit key, with the published sizes', async () => {
    const vk = await vaultKey()
    const me = await generatePqKeyPair(vk)
    expect(base64ToBytes(me.pqPublicKey)).toHaveLength(1216)
    const raw = randomBytes(32)
    const wrapped = await wrapKeyToPq(raw, me.pqPublicKey, 'collection')
    const [prefix, ct, iv, body] = wrapped.split('.')
    expect(prefix).toBe('pq1')
    expect(base64ToBytes(ct)).toHaveLength(1120)
    expect(base64ToBytes(iv)).toHaveLength(12)
    expect(base64ToBytes(body)).toHaveLength(48)
    expect(await unwrapPqKeyBytes(wrapped, me.protectedPqPrivateKey, vk, 'collection')).toEqual(raw)
  })

  it('never wraps the same key the same way twice', async () => {
    const vk = await vaultKey()
    const me = await generatePqKeyPair(vk)
    const raw = randomBytes(32)
    expect(await wrapKeyToPq(raw, me.pqPublicKey, 'collection')).not.toBe(await wrapKeyToPq(raw, me.pqPublicKey, 'collection'))
  })

  it('a wrap made for one purpose cannot be opened as the other', async () => {
    const vk = await vaultKey()
    const me = await generatePqKeyPair(vk)
    const wrapped = await wrapKeyToPq(randomBytes(32), me.pqPublicKey, 'emergency')
    await expect(unwrapPqKeyBytes(wrapped, me.protectedPqPrivateKey, vk, 'collection')).rejects.toThrow()
  })

  it('only the recipient can open it, and a changed byte is refused', async () => {
    const vk = await vaultKey()
    const alice = await generatePqKeyPair(vk)
    const bob = await generatePqKeyPair(vk)
    const wrapped = await wrapKeyToPq(randomBytes(32), alice.pqPublicKey, 'collection')
    await expect(unwrapPqKeyBytes(wrapped, bob.protectedPqPrivateKey, vk, 'collection')).rejects.toThrow()
    // Wrong vault key: the private seed itself will not open.
    await expect(unwrapPqKeyBytes(wrapped, alice.protectedPqPrivateKey, await vaultKey(), 'collection')).rejects.toThrow()
    const parts = wrapped.split('.')
    const ct = base64ToBytes(parts[1])
    ct[100] ^= 1
    const tampered = [parts[0], btoa(String.fromCharCode(...ct)), parts[2], parts[3]].join('.')
    await expect(unwrapPqKeyBytes(tampered, alice.protectedPqPrivateKey, vk, 'collection')).rejects.toThrow()
  })

  it('refuses a key that is not 32 bytes or a public key of the wrong size', async () => {
    const vk = await vaultKey()
    const me = await generatePqKeyPair(vk)
    await expect(wrapKeyToPq(randomBytes(16), me.pqPublicKey, 'collection')).rejects.toThrow('32 bytes')
    await expect(wrapKeyToPq(randomBytes(32), btoa('short'), 'collection')).rejects.toThrow('post-quantum public key')
  })
})

describe('choosing the scheme', () => {
  it('writing post-quantum is OFF until every reader has shipped', () => {
    expect(WRITE_PQ_WRAP).toBe(false)
  })

  it('wraps post-quantum when switched on and the recipient has the key; RSA otherwise; reads both', async () => {
    const account = await createAccountKeys('pq@example.com', 'correct horse battery staple', ACCOUNT_KDF)
    expect(account.pqPublicKey).toBeTruthy()
    const mine = { protectedPrivateKey: account.protectedPrivateKey, protectedPqPrivateKey: account.protectedPqPrivateKey }
    const recipient = { publicKey: account.publicKey, pqPublicKey: account.pqPublicKey }
    const raw = randomBytes(32)

    const pq = await wrapKeyTo(raw, recipient, 'collection', { pq: true })
    expect(isPqWrap(pq)).toBe(true)
    const rsa = await wrapKeyTo(raw, recipient, 'collection', { pq: false })
    expect(isPqWrap(rsa)).toBe(false)
    const rsaOnly = await wrapKeyTo(raw, { publicKey: account.publicKey, pqPublicKey: null }, 'collection', { pq: true })
    expect(isPqWrap(rsaOnly)).toBe(false) // a person without the key still gets a wrap

    for (const wrapped of [pq, rsa, rsaOnly]) {
      expect(await unwrapKeyBytesWith(wrapped, mine, account.vaultKey, 'collection key')).toEqual(raw)
    }
    // Older callers passing only the RSA key still read RSA wraps…
    expect(await unwrapKeyBytesWith(rsa, account.protectedPrivateKey, account.vaultKey)).toEqual(raw)
    // …and are told plainly what is missing for a pq1 wrap.
    await expect(unwrapKeyBytesWith(pq, account.protectedPrivateKey, account.vaultKey, 'collection key'))
      .rejects.toThrow('post-quantum key')
    // Emergency purpose is taken from the label.
    const emergency = await wrapKeyTo(raw, recipient, 'emergency', { pq: true })
    expect(await unwrapKeyBytesWith(emergency, mine, account.vaultKey, 'vault key')).toEqual(raw)
    await expect(unwrapKeyBytesWith(emergency, mine, account.vaultKey, 'collection key')).rejects.toThrow()
  }, 30_000)
})
