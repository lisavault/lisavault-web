/**
 * Where to send somebody after they sign in or sign up.
 *
 * ONE implementation, deliberately. Two copies of a security check are two copies that
 * will drift, and this one has a real consequence: on a password manager, an
 * attacker-chosen destination reached immediately after signup — while the user is
 * primed to type the master password they just created — is a credible phishing
 * hand-off. Anything not obviously an internal path falls back to the vault.
 *
 * Rejected, and why each matters:
 *   - absolute URLs             `https://evil.example`  — the obvious open redirect
 *   - protocol-relative URLs    `//evil.example`        — the same trick, fewer characters,
 *                                                         and the one a naive
 *                                                         `startsWith('/')` check misses
 *   - anything not starting `/` — relative paths would resolve against the current
 *                                 route and are never what a caller means here
 */
export const VAULT_HOME = '/vault'

export const safeRedirect = (candidate: string | null | undefined): string => {
  if (!candidate) return VAULT_HOME
  if (!candidate.startsWith('/')) return VAULT_HOME
  if (candidate.startsWith('//')) return VAULT_HOME
  // `/\evil.example` is treated as protocol-relative by some parsers.
  if (candidate.startsWith('/\\')) return VAULT_HOME
  return candidate
}

/** Reads and sanitises `?next=` from a location's search string. */
export const nextFromSearch = (search: string): string =>
  safeRedirect(new URLSearchParams(search).get('next'))
