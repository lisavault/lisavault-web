import { describe, expect, it } from 'vitest'

import { inVault } from './VaultFilters'
import type { DecryptedCipher } from '@/types/vault'

// The `collection` param picks WHICH vault; a wrong branch here shows somebody's shared
// items as personal (or hides them), so each value is pinned.
const item = (collectionId: string | null) => ({ collectionId }) as DecryptedCipher

describe('inVault', () => {
  it('no vault selected shows everything', () => {
    expect(inVault(item(null), null)).toBe(true)
    expect(inVault(item('c1'), null)).toBe(true)
  })

  it('"personal" is only items in no collection', () => {
    expect(inVault(item(null), 'personal')).toBe(true)
    expect(inVault(item('c1'), 'personal')).toBe(false)
  })

  it('a collection id is only that collection', () => {
    expect(inVault(item('c1'), 'c1')).toBe(true)
    expect(inVault(item('c2'), 'c1')).toBe(false)
    expect(inVault(item(null), 'c1')).toBe(false)
  })

  it('legacy "shared" links still mean any collection', () => {
    expect(inVault(item('c1'), 'shared')).toBe(true)
    expect(inVault(item(null), 'shared')).toBe(false)
  })
})
