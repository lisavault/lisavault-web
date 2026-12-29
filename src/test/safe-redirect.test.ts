import { describe, expect, it } from 'vitest'

import { nextFromSearch, safeRedirect, VAULT_HOME } from '@/lib/safe-redirect'

/**
 * The post-auth destination.
 *
 * Two callers read `?next=` — `SignupPage` and `RedirectIfSignedIn` — and they race:
 * `applySession` flips the session to unlocked, so the guard usually redirects before
 * the page's own `navigate()` runs. They share this helper precisely so they can never
 * disagree about where somebody lands, or about what counts as safe.
 *
 * On a password manager an open redirect here is not cosmetic. The destination is
 * reached the instant an account is created, while the user is primed to type the
 * master password they just chose — an ideal moment to hand them to a lookalike page.
 */
describe('safeRedirect', () => {
  it('allows an internal path', () => {
    expect(safeRedirect('/vault/settings/billing')).toBe('/vault/settings/billing')
    expect(safeRedirect('/vault')).toBe('/vault')
  })

  it('keeps a query string and hash on an internal path', () => {
    expect(safeRedirect('/vault?item=abc#x')).toBe('/vault?item=abc#x')
  })

  it.each([
    ['https://evil.example', 'an absolute URL'],
    ['http://evil.example', 'an absolute http URL'],
    ['//evil.example', 'a protocol-relative URL — the trick a startsWith("/") check misses'],
    ['/\\evil.example', 'a backslash variant some parsers treat as protocol-relative'],
    ['javascript:alert(1)', 'a javascript: URL'],
    ['vault/settings', 'a relative path, which would resolve against the current route'],
    ['', 'an empty value'],
  ])('refuses %s (%s)', (candidate) => {
    expect(safeRedirect(candidate)).toBe(VAULT_HOME)
  })

  it('refuses a missing value', () => {
    expect(safeRedirect(null)).toBe(VAULT_HOME)
    expect(safeRedirect(undefined)).toBe(VAULT_HOME)
  })
})

describe('nextFromSearch', () => {
  it('reads and decodes the parameter', () => {
    expect(nextFromSearch('?next=%2Fvault%2Fsettings%2Fbilling')).toBe('/vault/settings/billing')
  })

  it('falls back when the parameter is absent', () => {
    expect(nextFromSearch('')).toBe(VAULT_HOME)
    expect(nextFromSearch('?other=1')).toBe(VAULT_HOME)
  })

  it('sanitises what it reads — decoding must not be a bypass', () => {
    expect(nextFromSearch('?next=https%3A%2F%2Fevil.example')).toBe(VAULT_HOME)
    expect(nextFromSearch('?next=%2F%2Fevil.example')).toBe(VAULT_HOME)
  })
})
