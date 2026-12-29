import { env } from '@/config/env'

/**
 * Invite friends → a year of Premium (rules live on the server: referral.service.js).
 *
 * A friend arrives on ANY page with `?ref=CODE`. The code is kept in this browser for
 * 30 days so it still counts if they look around and sign up tomorrow, and it is sent
 * once, with the sign-up. It is not a secret — it identifies who invited, nothing else.
 */

const KEY = 'lisavault.ref'
const KEEP_MS = 30 * 24 * 60 * 60 * 1000
// Crockford base32 without I, L, O, U — the same alphabet the server issues.
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/

export function cleanReferralCode(value: string | null | undefined): string | null {
  const code = (value ?? '').trim().toUpperCase()
  return CODE_RE.test(code) ? code : null
}

/** Call with `location.search`. Stores a valid code; ignores everything else. */
export function captureReferral(search: string, now = Date.now()): void {
  const code = cleanReferralCode(new URLSearchParams(search).get('ref'))
  if (!code) return
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: now }))
  } catch {
    // Private mode / storage blocked: the invite simply will not count. Never an error.
  }
}

export function pendingReferral(now = Date.now()): string | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { code?: string; at?: number }
    if (typeof parsed.at !== 'number' || now - parsed.at > KEEP_MS) {
      localStorage.removeItem(KEY)
      return null
    }
    return cleanReferralCode(parsed.code)
  } catch {
    return null
  }
}

export function clearReferral(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nothing to clear
  }
}

/**
 * The Google Play link, carrying the invite code if this visitor arrived with one.
 *
 * Play hands the `referrer` value to the app on its first open (Install Referrer), and
 * the Android app sends it with its sign-up — so a friend who installs the app instead
 * of signing up here still counts. No code → the plain store link, unchanged.
 */
export function androidStoreUrl(search = typeof location === 'undefined' ? '' : location.search): string {
  const code = cleanReferralCode(new URLSearchParams(search).get('ref')) ?? pendingReferral()
  if (!code) return env.androidUrl
  const joiner = env.androidUrl.includes('?') ? '&' : '?'
  return `${env.androidUrl}${joiner}referrer=${encodeURIComponent(`ref=${code}`)}`
}

/** The home page, not the sign-up form: a friend who has never heard of us reads first. */
export const inviteLink = (code: string) => `${env.siteUrl}/?ref=${code}`

export const inviteMessage = (code: string) =>
  `I keep my passwords in ${env.brandName}. It also lets you send a password as a link that `
  + `deletes itself, instead of pasting it in WhatsApp. It is free: ${inviteLink(code)}`
