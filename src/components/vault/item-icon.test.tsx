/**
 * @vitest-environment jsdom
 *
 * A website icon tells whoever serves it which site is saved. Until 2026-12-14 this
 * component loaded icons from Google's favicon service; it must fetch nothing.
 */
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ItemIcon } from './ItemIcon'
import { CipherType, type DecryptedCipher } from '@/types/vault'

const login = (uri: string): DecryptedCipher =>
  ({
    id: '1',
    type: CipherType.Login,
    folderId: null,
    collectionId: null,
    favorite: false,
    deletedAt: null,
    revisionDate: '2026-12-14T00:00:00Z',
    createdAt: '2026-12-14T00:00:00Z',
    data: { name: 'HDFC NetBanking', login: { username: 'u', password: 'p', uris: [{ uri }] } },
  }) as unknown as DecryptedCipher

describe('ItemIcon', () => {
  it('fetches nothing for a login with a website — no image, no URL anywhere', () => {
    const { container } = render(<ItemIcon cipher={login('https://netbanking.hdfcbank.com/login')} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.innerHTML).not.toMatch(/https?:|google|gstatic/i)
  })

  it('shows a letter taken from the website', () => {
    const { container } = render(<ItemIcon cipher={login('https://github.com')} />)
    expect(container.textContent?.trim()).toMatch(/^G/i)
  })
})
