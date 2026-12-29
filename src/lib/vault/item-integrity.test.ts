import { describe, expect, it } from 'vitest'

import { importAesKey, openItem, peekItemSeal, randomBytes } from '@/lib/crypto'
import { checkIntegrity } from './item-integrity'
import { decryptItem, encryptItem, nextSeal, WRITE_ITEM_V2 } from './item-format'

const s = (id: string, revision: number) => ({ id: id.padEnd(22, 'A'), revision })

describe('item integrity — copies and rollbacks', () => {
  it('a fresh device accepts what it sees and remembers it', () => {
    const r = checkIntegrity([{ rowId: 'r1', seal: s('x', 2) }, { rowId: 'r2', seal: s('y', 5) }], {})
    expect(r.issues).toEqual({})
    expect(r.seen).toEqual({ [s('x', 0).id]: 2, [s('y', 0).id]: 5 })
  })

  it('a revision lower than one already seen is a rollback', () => {
    const r = checkIntegrity([{ rowId: 'r1', seal: s('x', 2) }], { [s('x', 0).id]: 4 })
    expect(r.issues).toEqual({ r1: 'rolled_back' })
  })

  it('🔴 a flagged item never lowers the remembered revision', () => {
    const r = checkIntegrity([{ rowId: 'r1', seal: s('x', 2) }], { [s('x', 0).id]: 4 })
    expect(r.seen[s('x', 0).id]).toBe(4)
  })

  it('the same revision again is fine (another device, same change), and higher moves forward', () => {
    expect(checkIntegrity([{ rowId: 'r1', seal: s('x', 4) }], { [s('x', 0).id]: 4 }).issues).toEqual({})
    expect(checkIntegrity([{ rowId: 'r1', seal: s('x', 6) }], { [s('x', 0).id]: 4 }).seen[s('x', 0).id]).toBe(6)
  })

  it('two rows with one item id are both flagged as copied, and teach nothing', () => {
    const r = checkIntegrity([{ rowId: 'r1', seal: s('x', 3) }, { rowId: 'r2', seal: s('x', 3) }], {})
    expect(r.issues).toEqual({ r1: 'copied', r2: 'copied' })
    expect(r.seen).toEqual({})
  })

  it('v1 items (no seal) are left alone', () => {
    expect(checkIntegrity([{ rowId: 'r1', seal: null }], { foo: 9 })).toEqual({ issues: {}, seen: { foo: 9 } })
  })
})

describe('item format — the one write/read path', () => {
  it('🔴 v2 WRITING is off until every app can read it', () => {
    expect(WRITE_ITEM_V2).toBe(false)
  })

  it('with writing off, a new item is still v1 and opens', async () => {
    const key = await importAesKey(randomBytes(32))
    const blob = await encryptItem({ name: 'Bank' } as never, key, { type: 1, collectionId: null })
    expect(blob.startsWith('v1.')).toBe(true)
    expect((await decryptItem(blob, key, { type: 1, collectionId: null })).data).toEqual({ name: 'Bank' })
  })

  it('with writing on: a new item gets an id and revision 1; a change keeps the id and raises it', async () => {
    const key = await importAesKey(randomBytes(32))
    const first = await encryptItem({ name: 'Bank' } as never, key, { type: 1, collectionId: null }, { writeV2: true })
    const seal = peekItemSeal(first)!
    expect(seal.revision).toBe(1)
    const second = await encryptItem({ name: 'Bank 2' } as never, key, { type: 1, collectionId: null, previous: seal }, { writeV2: true })
    expect(peekItemSeal(second)).toEqual({ id: seal.id, revision: 2 })
  })

  it('a personal item is sealed to "personal", a shared one to its folder id', async () => {
    const key = await importAesKey(randomBytes(32))
    const shared = await encryptItem({ name: 'Wifi' } as never, key, { type: 1, collectionId: '65f0c0ffee0000000000abcd' }, { writeV2: true })
    await expect(openItem(shared, key, { type: 1, place: 'personal' })).rejects.toThrow()
    expect((await decryptItem(shared, key, { type: 1, collectionId: '65f0c0ffee0000000000abcd' })).data).toEqual({ name: 'Wifi' })
  })

  it('a v1 item that is changed becomes revision 1 of a new id', () => {
    const seal = nextSeal(null)
    expect(seal.revision).toBe(1)
    expect(seal.id).toMatch(/^[A-Za-z0-9_-]{22}$/)
  })
})
