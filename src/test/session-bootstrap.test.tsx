// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Audit 2026-12-28: opening the app offline, or during a deploy, signed the user out for
 * good — the refresh token and the remembered vault key were deleted on ANY startup error.
 * Now only a refused session signs out; anything else is `unreachable` with Retry.
 */

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function freshStore() {
  vi.resetModules()
  const client = await import('@/lib/api/client')
  const { useSessionStore } = await import('@/stores/session')
  return { client, useSessionStore }
}

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

describe('startup', () => {
  it.each([
    ['no network', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a 502 during a deploy', () => json(502, { message: 'bad gateway' })],
  ])('%s → "unreachable", and the session is KEPT', async (_label, answer) => {
    vi.stubGlobal('fetch', vi.fn(async () => answer()))
    const { client, useSessionStore } = await freshStore()
    client.setRefreshToken('keep-me')
    await useSessionStore.getState().bootstrap()
    expect(useSessionStore.getState().status).toBe('unreachable')
    expect(client.getRefreshToken()).toBe('keep-me')
  })

  it('a refused session still signs out', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(401, { message: 'Session expired.' })))
    const { client, useSessionStore } = await freshStore()
    client.setRefreshToken('dead')
    await useSessionStore.getState().bootstrap()
    expect(useSessionStore.getState().status).toBe('signedOut')
    expect(client.getRefreshToken()).toBeNull()
  })

  it('Retry after the network is back lands in the vault', async () => {
    let online = false
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (!online) throw new TypeError('Failed to fetch')
      const url = String(input)
      if (url.endsWith('auth/refresh')) return json(200, { accessToken: 'a', refreshToken: 'r2' })
      return json(200, { profile: { id: 'u1', email: 'a@b.example' }, keys: {} })
    }))
    const { client, useSessionStore } = await freshStore()
    client.setRefreshToken('r1')
    await useSessionStore.getState().bootstrap()
    expect(useSessionStore.getState().status).toBe('unreachable')
    online = true
    await useSessionStore.getState().bootstrap()
    expect(useSessionStore.getState().status).toBe('locked')
  })
})
