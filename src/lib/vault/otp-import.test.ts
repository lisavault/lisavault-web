import { describe, expect, it } from 'vitest'

import { CipherType, type DecryptedCipher } from '@/types/vault'
import { otpItemName, otpStorageValue, parseOtpQr, planOtpImport } from './otp-import'

/**
 * 🔴 The inputs and expected values here are repeated, character for character, in Android's
 * `OtpImportTest`. Change one side and change the other: a code imported on one platform
 * must produce the same digits on the other.
 */
export const GOOGLE_EXPORT =
  'otpauth-migration://offline?data=Ci4KCkhlbGxvId6tvu8SEWFsaWNlQGV4YW1wbGUuY29tGgdFeGFtcGxlIAEoATACCjUKFDEyMzQ1Njc4OTAxMjM0NTY3ODkwEhVXb3JrIE1haWw6Ym9iQGNvcnAuaW4aACACKAIwAgomChFjb3VudGVyYmFzZWQxMjM0NRIDb2xkGgZMZWdhY3kgASgBMAEQARgCIAAowMQH'

const login = (id: string, name: string, totp = '', deleted = false): DecryptedCipher => ({
  id,
  type: CipherType.Login,
  folderId: null,
  collectionId: null,
  favorite: false,
  deletedAt: deleted ? '2026-01-01T00:00:00Z' : null,
  revisionDate: '',
  createdAt: '',
  data: { name, notes: '', fields: [], login: { username: '', password: 'x', totp, uris: [] } },
})

describe('parseOtpQr — a single code', () => {
  it('reads an ordinary website QR', () => {
    const r = parseOtpQr('otpauth://totp/Netflix:me%40example.com?secret=jbsw%20y3dp-ehpk3pxp&issuer=Netflix')!
    expect(r.entries).toEqual([
      { issuer: 'Netflix', account: 'me@example.com', secret: 'JBSWY3DPEHPK3PXP', digits: 6, period: 30, algorithm: 'SHA-1' },
    ])
    expect(otpStorageValue(r.entries[0])).toBe('JBSWY3DPEHPK3PXP')
    expect(otpItemName(r.entries[0])).toBe('Netflix')
  })

  it('survives a label with raw spaces, a plus and a stray percent', () => {
    const r = parseOtpQr('otpauth://totp/My Bank:me+tag@x.in 100%?secret=JBSWY3DPEHPK3PXP====&issuer=My+Bank')!
    expect(r.entries[0]).toMatchObject({ issuer: 'My Bank', account: 'me+tag@x.in 100%', secret: 'JBSWY3DPEHPK3PXP' })
  })

  it('keeps digits, period and algorithm by storing a full link', () => {
    const r = parseOtpQr('otpauth://totp/Corp%20VPN:bob?secret=GEZDGNBVGY3TQOJQ&algorithm=SHA256&digits=8&period=60')!
    expect(r.entries[0]).toMatchObject({ issuer: 'Corp VPN', account: 'bob', digits: 8, period: 60, algorithm: 'SHA-256' })
    expect(otpStorageValue(r.entries[0])).toBe(
      'otpauth://totp/Corp%20VPN%3Abob?secret=GEZDGNBVGY3TQOJQ&issuer=Corp%20VPN&algorithm=SHA256&digits=8&period=60',
    )
    // …and that link reads back to the same thing.
    expect(parseOtpQr(otpStorageValue(r.entries[0]))!.entries[0]).toEqual(r.entries[0])
  })

  it('reports a counter-based code as skipped, and anything else as not a code', () => {
    expect(parseOtpQr('otpauth://hotp/X:y?secret=JBSWY3DPEHPK3PXP&counter=1')).toEqual({ entries: [], skipped: 1, batch: null })
    expect(parseOtpQr('https://example.com')).toBeNull()
    expect(parseOtpQr('otpauth://totp/X?secret=not!base32')).toBeNull()
    expect(parseOtpQr('WIFI:S:home;T:WPA;P:pw;;')).toBeNull()
  })
})

describe('parseOtpQr — a Google Authenticator export', () => {
  it('reads every time-based account and counts the rest', () => {
    const r = parseOtpQr(GOOGLE_EXPORT)!
    expect(r.entries).toEqual([
      { issuer: 'Example', account: 'alice@example.com', secret: 'JBSWY3DPEHPK3PXP', digits: 6, period: 30, algorithm: 'SHA-1' },
      { issuer: 'Work Mail', account: 'bob@corp.in', secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', digits: 8, period: 30, algorithm: 'SHA-256' },
    ])
    expect(r.skipped).toBe(1)
    expect(r.batch).toEqual({ index: 1, size: 2 })
    expect(otpStorageValue(r.entries[1])).toBe(
      'otpauth://totp/Work%20Mail%3Abob%40corp.in?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Work%20Mail&algorithm=SHA256&digits=8&period=30',
    )
  })

  it('refuses a damaged export rather than importing half of it', () => {
    expect(parseOtpQr(GOOGLE_EXPORT.slice(0, 80))).toBeNull()
    expect(parseOtpQr('otpauth-migration://offline?data=%%%')).toBeNull()
  })
})

describe('planOtpImport', () => {
  const entries = parseOtpQr(GOOGLE_EXPORT)!.entries

  it('joins the one login with the same name and no code; otherwise makes a new item', () => {
    const plan = planOtpImport(entries, [login('a', 'example'), login('b', 'Something else')])
    expect(plan[0].target).toEqual({ kind: 'existing', cipherId: 'a', name: 'example' })
    expect(plan[1].target).toEqual({ kind: 'new' })
  })

  it('never guesses between two logins of the same name, and ignores the trash', () => {
    expect(planOtpImport(entries, [login('a', 'Example'), login('b', 'Example')])[0].target).toEqual({ kind: 'new' })
    expect(planOtpImport(entries, [login('a', 'Example', '', true)])[0].target).toEqual({ kind: 'new' })
  })

  it('marks a key the vault already holds, and a key repeated in the same scan', () => {
    const held = planOtpImport(entries, [login('a', 'Old name', 'jbsw y3dp ehpk 3pxp')])
    expect(held[0].target).toEqual({ kind: 'duplicate', name: 'Old name' })
    const twice = planOtpImport([entries[0], entries[0]], [])
    expect(twice.map((r) => r.target.kind)).toEqual(['new', 'duplicate'])
  })
})
