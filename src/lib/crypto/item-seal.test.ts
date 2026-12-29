import { describe, expect, it } from 'vitest'

import { encryptText, importAesKey } from './encstring'
import { randomBytes } from './encoding'
import {
  ITEM_SEAL_LABEL,
  itemAssociatedData,
  newItemId,
  openItem,
  peekItemSeal,
  sealItem,
} from './item-seal'

const key = () => importAesKey(randomBytes(32))
const LOGIN = { type: 1, place: 'personal' }
const SEAL = { id: 'AAAAAAAAAAAAAAAAAAAAAA', revision: 3 }

describe('item seal (v2)', () => {
  it('round-trips, and the blob carries its id and revision in the clear', async () => {
    const k = await key()
    const blob = await sealItem('{"name":"Bank"}', k, LOGIN, SEAL)
    expect(blob.startsWith(`v2.${SEAL.id}.3.`)).toBe(true)
    expect(blob).not.toContain('Bank')
    expect(await openItem(blob, k, LOGIN)).toEqual({ plaintext: '{"name":"Bank"}', seal: SEAL })
  })

  it('still opens v1 items, which carry no seal', async () => {
    const k = await key()
    const v1 = await encryptText('{"name":"Old"}', k)
    expect(await openItem(v1, k, LOGIN)).toEqual({ plaintext: '{"name":"Old"}', seal: null })
  })

  it('🔴 shown as a different TYPE, it does not open', async () => {
    const k = await key()
    const blob = await sealItem('x', k, LOGIN, SEAL)
    await expect(openItem(blob, k, { type: 3, place: 'personal' })).rejects.toThrow()
  })

  it('🔴 shown in a different PLACE (personal ↔ shared folder), it does not open', async () => {
    const k = await key()
    const blob = await sealItem('x', k, LOGIN, SEAL)
    await expect(openItem(blob, k, { type: 1, place: '65f0c0ffee0000000000abcd' })).rejects.toThrow()
  })

  it('🔴 an edited id or revision in the blob does not open', async () => {
    const k = await key()
    const blob = await sealItem('x', k, LOGIN, SEAL)
    const parts = blob.split('.')
    const otherId = [parts[0], 'BBBBBBBBBBBBBBBBBBBBBB', ...parts.slice(2)].join('.')
    const lowerRev = [parts[0], parts[1], '2', ...parts.slice(3)].join('.')
    await expect(openItem(otherId, k, LOGIN)).rejects.toThrow()
    await expect(openItem(lowerRev, k, LOGIN)).rejects.toThrow()
  })

  it('the wrong key fails the same way', async () => {
    const blob = await sealItem('x', await key(), LOGIN, SEAL)
    await expect(openItem(blob, await key(), LOGIN)).rejects.toThrow()
  })

  it('refuses to seal with a bad id, revision, type or place', async () => {
    const k = await key()
    await expect(sealItem('x', k, LOGIN, { id: 'short', revision: 1 })).rejects.toThrow()
    await expect(sealItem('x', k, LOGIN, { id: SEAL.id, revision: 0 })).rejects.toThrow()
    await expect(sealItem('x', k, { type: 1.5, place: 'personal' }, SEAL)).rejects.toThrow()
    await expect(sealItem('x', k, { type: 1, place: 'has.dot' }, SEAL)).rejects.toThrow()
  })

  it('malformed values are refused, not guessed at', async () => {
    const k = await key()
    await expect(openItem('v2.only.three', k, LOGIN)).rejects.toThrow()
    await expect(openItem('v3.a.b.c.d', k, LOGIN)).rejects.toThrow()
  })

  it('new item ids are 128 random bits, base64url, 22 characters', () => {
    const a = newItemId()
    expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(newItemId()).not.toBe(a)
  })

  it('peek reads the seal without decrypting (v2 only)', async () => {
    const k = await key()
    expect(peekItemSeal(await sealItem('x', k, LOGIN, SEAL))).toEqual(SEAL)
    expect(peekItemSeal(await encryptText('x', k))).toBeNull()
  })

  it('🔴 the associated data is pinned: label, id, revision, type, place — newline-separated', () => {
    expect(ITEM_SEAL_LABEL).toBe('lisavault-item-v2')
    expect(new TextDecoder().decode(itemAssociatedData(SEAL, { type: 2, place: 'personal' })))
      .toBe('lisavault-item-v2\nAAAAAAAAAAAAAAAAAAAAAA\n3\n2\npersonal')
  })
})
