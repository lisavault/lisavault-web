import { describe, expect, it } from 'vitest'

import { CipherType, emptyCipherData, type DecryptedCipher } from '@/types/vault'
import { defaultChosen, shareFields, shareText } from './share'

/**
 * 🔴 The expected strings here are repeated, character for character, in Android's
 * `ItemShareTest`. An item shared from either app must read the same.
 */
const item = (type: CipherType, patch: (d: DecryptedCipher['data']) => void): DecryptedCipher => {
  const data = emptyCipherData(type)
  patch(data)
  return { id: 'x', type, folderId: null, collectionId: null, favorite: false, deletedAt: null, revisionDate: '', createdAt: '', data }
}

describe('share an item as a link', () => {
  const netflix = item(CipherType.Login, (d) => {
    d.name = 'Netflix'
    d.notes = 'Profile PIN 4321'
    d.fields = [{ name: 'Plan', value: 'Premium', type: 'text' }]
    d.login = { username: 'me@example.com', password: 'p@ss word', totp: 'JBSWY3DPEHPK3PXP', uris: [{ uri: 'https://netflix.com' }, { uri: '' }] }
  })

  it('ticks what is needed to sign in, and nothing else', () => {
    const fields = shareFields(netflix)
    expect(fields.map((f) => [f.id, f.label, f.on])).toEqual([
      ['username', 'Username', true],
      ['password', 'Password', true],
      ['uri-0', 'Website', true],
      ['totp', 'Authenticator key', false],
      ['field-0', 'Plan', false],
      ['notes', 'Notes', false],
    ])
    expect(shareText(netflix.data.name, fields, defaultChosen(fields))).toBe(
      'Netflix\nUsername: me@example.com\nPassword: p@ss word\nWebsite: https://netflix.com',
    )
  })

  it('writes everything when everything is ticked', () => {
    const fields = shareFields(netflix)
    expect(shareText(netflix.data.name, fields, new Set(fields.map((f) => f.id)))).toBe(
      'Netflix\nUsername: me@example.com\nPassword: p@ss word\nWebsite: https://netflix.com\n' +
        'Authenticator key: JBSWY3DPEHPK3PXP\nPlan: Premium\nNotes: Profile PIN 4321',
    )
  })

  it('a card', () => {
    const card = item(CipherType.Card, (d) => {
      d.name = 'HDFC debit'
      d.card = { cardholderName: 'A Kumar', brand: 'Visa', number: '4111 1111 1111 1111', expMonth: '08', expYear: '29', code: '123' }
    })
    const fields = shareFields(card)
    expect(shareText(card.data.name, fields, defaultChosen(fields))).toBe(
      'HDFC debit\nCardholder: A Kumar\nCard number: 4111 1111 1111 1111\nExpires: 08/29\nSecurity code: 123',
    )
  })

  it('a secure note sends its text, on its own lines when it has several', () => {
    const note = item(CipherType.Note, (d) => {
      d.name = 'Wi-Fi'
      d.notes = 'Name: Home\nPassword: abc'
    })
    const fields = shareFields(note)
    expect(shareText(note.data.name, fields, defaultChosen(fields))).toBe('Wi-Fi\nNotes:\nName: Home\nPassword: abc')
  })

  it('an identity leaves out what is empty', () => {
    const who = item(CipherType.Identity, (d) => {
      d.name = 'Me'
      d.identity = { ...d.identity!, firstName: 'Asha', lastName: 'Rao', panNumber: 'ABCDE1234F', city: 'Haridwar', country: 'India' }
    })
    const fields = shareFields(who)
    expect(shareText(who.data.name, fields, defaultChosen(fields))).toBe('Me\nName: Asha Rao\nPAN: ABCDE1234F\nAddress: Haridwar, India')
  })
})
