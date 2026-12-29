// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The console's HTTP client, and the one property that matters most about it:
 * it is a SEPARATE credential store from the vault client.
 *
 * The console can list every registered email address. The vault client runs on the
 * same origin in the same bundle. If the two ever shared an access-token variable or a
 * storage key, an admin token would ride along on vault requests (and vice versa), and
 * signing out of one would silently end the other. The server would reject the
 * mismatched token — the two families carry different `app` claims — but a client that
 * cannot make the mistake beats one that gets a 403 for it.
 *
 * These tests pin that separation, plus the refresh behaviour the vault client had to
 * learn the hard way (a stale credential can arrive as 401 OR 403, and must be
 * refreshed and replayed exactly once).
 */

type FetchArgs = Parameters<typeof fetch>

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function loadClients() {
  vi.resetModules()
  const admin = await import('@/lib/api/admin-client')
  const vault = await import('@/lib/api/client')
  return { admin, vault }
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the console and the vault do not share credentials', () => {
  it('stores its refresh token under its own key', async () => {
    const { admin, vault } = await loadClients()

    admin.setAdminRefreshToken('console-refresh')
    vault.setRefreshToken('vault-refresh')

    expect(localStorage.getItem('lisavault.admin.rt')).toBe('console-refresh')
    expect(localStorage.getItem('bitsaver.rt')).toBe('vault-refresh')
    expect(admin.getAdminRefreshToken()).toBe('console-refresh')
    expect(vault.getRefreshToken()).toBe('vault-refresh')
  })

  it('clearing the console session leaves the vault session alone', async () => {
    const { admin, vault } = await loadClients()
    admin.setAdminRefreshToken('console-refresh')
    vault.setRefreshToken('vault-refresh')

    admin.clearAdminTokens()

    expect(admin.getAdminRefreshToken()).toBeNull()
    expect(vault.getRefreshToken()).toBe('vault-refresh')
  })

  it('an admin access token is never attached to a vault request', async () => {
    const { admin, vault } = await loadClients()
    const seen: (string | undefined)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: FetchArgs[0], init?: FetchArgs[1]) => {
        seen.push((init?.headers as Record<string, string> | undefined)?.Authorization)
        return jsonResponse(200, { ok: true })
      }),
    )

    // Only the console is signed in.
    admin.setAdminAccessToken('admin-token')

    await vault.apiRequest('vault/sync')
    expect(seen[0]).toBeUndefined()

    await admin.adminRequest('admin/analytics/overview')
    expect(seen[1]).toBe('Bearer admin-token')
  })
})

describe('silent refresh', () => {
  /** Rejects the stale token once with `status`, then honours the refreshed one. */
  function stubServer(status: number) {
    const calls: string[] = []
    const fetchMock = vi.fn(async (input: FetchArgs[0], init?: FetchArgs[1]) => {
      const url = String(input)
      calls.push(url)
      if (url.endsWith('admin/auth/refresh')) {
        return jsonResponse(200, { accessToken: 'fresh', refreshToken: 'rotated' })
      }
      const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization
      if (authorization !== 'Bearer fresh') return jsonResponse(status, { message: 'stale' })
      return jsonResponse(200, { users: { total: 3 } })
    })
    vi.stubGlobal('fetch', fetchMock)
    return { calls, fetchMock }
  }

  it.each([401, 403])('refreshes against the ADMIN endpoint and replays after a %i', async (status) => {
    const { admin } = await loadClients()
    const { calls } = stubServer(status)
    admin.setAdminRefreshToken('stored')
    admin.setAdminAccessToken('stale')

    const result = await admin.adminRequest<{ users: { total: number } }>('admin/analytics/overview')

    expect(result.users.total).toBe(3)
    // It must hit the console's own refresh route, not the vault's `auth/refresh` —
    // that one would mint a USER session from a console refresh token, or more likely
    // just fail in a confusing way.
    const refreshCalls = calls.filter((url) => url.endsWith('auth/refresh'))
    expect(refreshCalls).toHaveLength(1)
    expect(refreshCalls[0]).toMatch(/bitsaver\/admin\/auth\/refresh$/)
    expect(calls.filter((url) => url.includes('analytics/overview'))).toHaveLength(2)
  })

  it('gives up rather than looping when the refresh itself fails', async () => {
    const { admin } = await loadClients()
    const fetchMock = vi.fn(async (input: FetchArgs[0]) =>
      String(input).endsWith('admin/auth/refresh')
        ? jsonResponse(401, { message: 'dead' })
        : jsonResponse(401, { message: 'stale' }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const lost = vi.fn()
    admin.setAdminSessionLostHandler(lost)
    admin.setAdminRefreshToken('stored')

    await expect(admin.adminRequest('admin/analytics/overview')).rejects.toThrow(/session ended/i)
    expect(lost).toHaveBeenCalledTimes(1)
    expect(admin.getAdminRefreshToken()).toBeNull()
    // original + one refresh attempt, and nothing more
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('signs out immediately when there is no refresh token to try', async () => {
    const { admin } = await loadClients()
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(401, { message: 'stale' })))
    const lost = vi.fn()
    admin.setAdminSessionLostHandler(lost)

    await expect(admin.adminRequest('admin/auth/me')).rejects.toThrow()
    expect(lost).toHaveBeenCalledTimes(1)
  })

  it('collapses concurrent rejections into a single refresh', async () => {
    const { admin } = await loadClients()
    const { calls } = stubServer(401)
    admin.setAdminRefreshToken('stored')
    admin.setAdminAccessToken('stale')

    await Promise.all([
      admin.adminRequest('admin/analytics/overview'),
      admin.adminRequest('admin/analytics/overview'),
      admin.adminRequest('admin/analytics/overview'),
    ])

    expect(calls.filter((url) => url.endsWith('admin/auth/refresh'))).toHaveLength(1)
  })

  it('never retries an enrolment request', async () => {
    // A 403 on an enrolment route means "this token is not a session", which is a
    // permanent verdict. Refreshing would swap in a session token the enrolment routes
    // do accept — turning a clear error into a confusing half-working state.
    const { admin } = await loadClients()
    const fetchMock = vi.fn(async () => jsonResponse(403, { message: 'not valid for this app' }))
    vi.stubGlobal('fetch', fetchMock)
    admin.setAdminRefreshToken('stored')
    admin.setEnrolmentToken('enrol-token')

    await expect(
      admin.adminRequest('admin/auth/2fa/setup', { method: 'POST', enrolment: true }),
    ).rejects.toThrow(/not valid for this app/i)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
