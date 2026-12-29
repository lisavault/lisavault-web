// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Silent-refresh regression tests.
 *
 * The live bug these exist for: auto-lock fires (idle, or the tab is hidden), the user
 * comes back and types their master password — which is a purely client-side unlock, so
 * nothing renews the 30-minute access token — and the first vault sync came back
 * "Forbidden: Invalid or expired token" because the server answered a failed jwt.verify
 * with 403 and the client only refreshed on 401. Reloading the page appeared to fix it,
 * for the worst possible reason: with no token in memory the request went out with no
 * Authorization header at all, which the server answers 401, which DID refresh.
 *
 * So: a rejected session must be refreshed and replayed on BOTH statuses.
 */

type FetchArgs = Parameters<typeof fetch>

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

/** A server that rejects the stale token once, then honours the refreshed one. */
function stubServer(rejectWith: number) {
  const calls: string[] = []
  const fetchMock = vi.fn(async (input: FetchArgs[0], init?: FetchArgs[1]) => {
    const url = String(input)
    calls.push(url)

    if (url.endsWith('auth/refresh')) {
      return jsonResponse(200, { accessToken: 'fresh-access', refreshToken: 'rotated-refresh' })
    }

    const authorization = (init?.headers as Record<string, string> | undefined)?.Authorization
    if (authorization !== 'Bearer fresh-access') {
      return jsonResponse(rejectWith, { message: 'Forbidden: Invalid or expired token' })
    }
    return jsonResponse(200, { ciphers: [], folders: [], syncedAt: 'now' })
  })

  vi.stubGlobal('fetch', fetchMock)
  return { calls, fetchMock }
}

async function loadClient() {
  vi.resetModules()
  return import('@/lib/api/client')
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('apiRequest silent refresh', () => {
  // The actual bug. Before the fix this threw ApiError(403).
  it('refreshes and replays when the server rejects the token with 403', async () => {
    const { calls } = stubServer(403)
    const { apiRequest, setAccessToken, setRefreshToken, getAccessToken } = await loadClient()

    setAccessToken('stale-access')
    setRefreshToken('valid-refresh')

    await expect(apiRequest('vault/sync')).resolves.toMatchObject({ syncedAt: 'now' })

    expect(calls.filter((url) => url.endsWith('auth/refresh'))).toHaveLength(1)
    expect(getAccessToken()).toBe('fresh-access')
    // The rotated refresh token must be the one persisted, or the next reload signs out.
    expect(localStorage.getItem('bitsaver.rt')).toBe('rotated-refresh')
  })

  it('still refreshes and replays on 401', async () => {
    const { calls } = stubServer(401)
    const { apiRequest, setAccessToken, setRefreshToken } = await loadClient()

    setAccessToken('stale-access')
    setRefreshToken('valid-refresh')

    await expect(apiRequest('vault/sync')).resolves.toMatchObject({ syncedAt: 'now' })
    expect(calls.filter((url) => url.endsWith('auth/refresh'))).toHaveLength(1)
  })

  it('gives up after one replay rather than looping', async () => {
    // A server that rejects even the refreshed token — the replay must not retry again.
    const fetchMock = vi.fn(async (input: FetchArgs[0]) =>
      String(input).endsWith('auth/refresh')
        ? jsonResponse(200, { accessToken: 'fresh-access', refreshToken: 'rotated-refresh' })
        : jsonResponse(403, { message: 'Forbidden: Invalid or expired token' }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { apiRequest, setAccessToken, setRefreshToken } = await loadClient()
    setAccessToken('stale-access')
    setRefreshToken('valid-refresh')

    await expect(apiRequest('vault/sync')).rejects.toThrow(/Invalid or expired token/)

    const vaultCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('vault/sync'))
    expect(vaultCalls).toHaveLength(2) // original + one replay, never more
  })

  it('signs the user out when there is no refresh token to fall back on', async () => {
    stubServer(403)
    const { apiRequest, setAccessToken, setSessionLostHandler } = await loadClient()

    const sessionLost = vi.fn()
    setSessionLostHandler(sessionLost)
    setAccessToken('stale-access')

    await expect(apiRequest('vault/sync')).rejects.toThrow(/session expired/i)
    expect(sessionLost).toHaveBeenCalledOnce()
  })

  // A parallel unlock fires several requests at once; each must not mint its own session,
  // because refresh tokens rotate and the losers would be left holding a dead one.
  it('collapses concurrent rejections into a single refresh', async () => {
    const { calls } = stubServer(403)
    const { apiRequest, setAccessToken, setRefreshToken } = await loadClient()

    setAccessToken('stale-access')
    setRefreshToken('valid-refresh')

    await Promise.all([
      apiRequest('vault/sync'),
      apiRequest('account/profile'),
      apiRequest('vault/ciphers'),
    ])

    expect(calls.filter((url) => url.endsWith('auth/refresh'))).toHaveLength(1)
  })
})

/**
 * Audit 2026-12-28: a refresh that could not reach the server, or met a 5xx during a deploy,
 * used to sign the user out (and lose any open edit). Only a REFUSED refresh may.
 */
describe('a failed refresh only signs out when the server refused it', () => {
  function stubRefresh(answer: () => Response | Promise<Response>) {
    const onLost = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (input: FetchArgs[0]) => {
      if (String(input).endsWith('auth/refresh')) return answer()
      return jsonResponse(401, { message: 'expired' })
    }))
    return onLost
  }

  it.each([
    ['a 503 during a deploy', () => jsonResponse(503, { message: 'down' })],
    ['a 429 rate limit', () => jsonResponse(429, { message: 'slow down' })],
    ['no network at all', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s keeps the session and reports "could not reach"', async (_label, answer) => {
    const onLost = stubRefresh(answer)
    const client = await loadClient()
    client.setSessionLostHandler(onLost)
    client.setAccessToken('stale')
    client.setRefreshToken('still-good')
    await expect(client.apiRequest('vault/sync')).rejects.toMatchObject({ status: 0 })
    expect(client.getRefreshToken()).toBe('still-good')
    expect(onLost).not.toHaveBeenCalled()
  })

  it('a refused refresh (401) still signs out', async () => {
    const onLost = stubRefresh(() => jsonResponse(401, { message: 'Session expired.' }))
    const client = await loadClient()
    client.setSessionLostHandler(onLost)
    client.setAccessToken('stale')
    client.setRefreshToken('dead')
    await expect(client.apiRequest('vault/sync')).rejects.toMatchObject({ status: 401 })
    expect(client.getRefreshToken()).toBeNull()
    expect(onLost).toHaveBeenCalledTimes(1)
  })

  it('🔴 another tab rotating the token mid-flight is NOT a dead session: retry with the new one', async () => {
    const client = await loadClient()
    let refreshes = 0
    vi.stubGlobal('fetch', vi.fn(async (input: FetchArgs[0], init?: FetchArgs[1]) => {
      const url = String(input)
      if (url.endsWith('auth/refresh')) {
        refreshes += 1
        const sent = JSON.parse(String(init?.body)).refreshToken
        if (sent === 'old') {
          // Meanwhile the other tab won the race and stored its rotated token.
          client.setRefreshToken('rotated-by-other-tab')
          return jsonResponse(401, { message: 'retired' })
        }
        return jsonResponse(200, { accessToken: 'fresh', refreshToken: 'rotated-again' })
      }
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization
      return auth === 'Bearer fresh' ? jsonResponse(200, { ok: true }) : jsonResponse(401, { message: 'expired' })
    }))
    client.setAccessToken('stale')
    client.setRefreshToken('old')
    await expect(client.apiRequest('vault/sync')).resolves.toEqual({ ok: true })
    expect(refreshes).toBe(2)
    expect(client.getRefreshToken()).toBe('rotated-again')
  })
})
