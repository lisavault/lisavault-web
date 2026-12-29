// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import {
  androidStoreUrl, captureReferral, cleanReferralCode, clearReferral, inviteLink, inviteMessage, pendingReferral,
} from './referral'

const DAY = 24 * 60 * 60 * 1000

describe('invite codes in the browser', () => {
  beforeEach(() => localStorage.clear())

  it('reads a code from any page address', () => {
    captureReferral('?ref=ab12cd34')
    expect(pendingReferral()).toBe('AB12CD34')
  })

  it('ignores junk, and junk never replaces a good code', () => {
    captureReferral('?ref=AB12CD34')
    captureReferral('?ref=<script>')
    captureReferral('?ref=')
    captureReferral('?other=1')
    expect(pendingReferral()).toBe('AB12CD34')
    expect(cleanReferralCode('AB12CD3L')).toBeNull() // L is not in the alphabet
    expect(cleanReferralCode(null)).toBeNull()
  })

  it('the latest invite wins', () => {
    captureReferral('?ref=AB12CD34')
    captureReferral('?ref=ZZ99YY88')
    expect(pendingReferral()).toBe('ZZ99YY88')
  })

  it('is kept for 30 days and then forgotten', () => {
    const t0 = 1_800_000_000_000
    captureReferral('?ref=AB12CD34', t0)
    expect(pendingReferral(t0 + 29 * DAY)).toBe('AB12CD34')
    expect(pendingReferral(t0 + 31 * DAY)).toBeNull()
    expect(localStorage.getItem('lisavault.ref')).toBeNull()
  })

  it('is gone once cleared, and tampered storage is no code', () => {
    captureReferral('?ref=AB12CD34')
    clearReferral()
    expect(pendingReferral()).toBeNull()
    localStorage.setItem('lisavault.ref', 'not json')
    expect(pendingReferral()).toBeNull()
    localStorage.setItem('lisavault.ref', JSON.stringify({ code: 'javascript:1', at: Date.now() }))
    expect(pendingReferral()).toBeNull()
  })

  it('the link goes to the home page and the message carries it', () => {
    expect(inviteLink('AB12CD34')).toMatch(/\/\?ref=AB12CD34$/)
    expect(inviteMessage('AB12CD34')).toContain(inviteLink('AB12CD34'))
  })

  it('the Play link carries the invite code, from the address or from an earlier visit', () => {
    const plain = 'https://play.google.com/store/apps/details?id=com.lisavaultt.app'
    expect(androidStoreUrl('')).toBe(plain)
    expect(androidStoreUrl('?ref=ab12cd34')).toBe(`${plain}&referrer=ref%3DAB12CD34`)
    captureReferral('?ref=ZZ12CD34')
    expect(androidStoreUrl('')).toBe(`${plain}&referrer=ref%3DZZ12CD34`)
    expect(androidStoreUrl('?ref=<script>')).toBe(`${plain}&referrer=ref%3DZZ12CD34`)
  })
})
