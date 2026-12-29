import { env } from '@/config/env'
import { ApiError } from '@/lib/api/client'
import type { EncString } from '@/lib/crypto'

/**
 * API for a Send-only account ("LisaVault Send") — email + emailed code, text Sends only.
 *
 * ⚠️ Deliberately NOT built on `api` from ./client. That client carries the VAULT session
 * and silently refreshes it; a Send-only session is a different identity with a different
 * token, and the two must never be attached to each other's requests. The server refuses
 * each token on the other's routes; this file makes sure we never even try.
 *
 * The token lives in localStorage so someone who sent a secret yesterday can see whether
 * it was opened today. What it unlocks is small by design: dates and counts of that
 * address's own Sends — never their text, never their links.
 */

const TOKEN_KEY = 'lisavault.send.token'

export interface SendOnlyAccount {
  email: string
  sendsLeftToday: number
  dailyLimit: number
  nextSendAt: string | null
  maxExpiryHours: number
}

export interface SendOnlySummary {
  id: string
  accessId: string
  hasPassword: boolean
  maxViews: number | null
  viewCount: number
  viewsLeft: number | null
  expiresAt: string
  createdAt: string
}

export const sendOnlySession = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },
  set: (token: string) => {
    try {
      localStorage.setItem(TOKEN_KEY, token)
    } catch {
      /* private mode: the session lasts for this page only */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY)
    } catch {
      /* nothing to clear */
    }
  },
}

async function request<T>(method: string, path: string, body?: unknown, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(`${env.apiBase}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.', 0)
  }

  const payload = (response.headers.get('content-type') ?? '').includes('application/json')
    ? await response.json().catch(() => null)
    : null

  if (!response.ok) {
    const message =
      payload && typeof payload === 'object' && 'message' in payload
        ? String((payload as { message: unknown }).message)
        : 'Something went wrong. Please try again.'
    throw new ApiError(message, response.status, payload)
  }
  return payload as T
}

export const sendOnlyApi = {
  start: (email: string) => request<{ sent: boolean; emailDelivery?: 'ok' | 'degraded' }>('POST', 'send-auth/start', { email }),
  /** `hasVault` means this address already has a full account and must sign in to it. */
  verify: (email: string, code: string) =>
    request<{ token?: string; account?: SendOnlyAccount; hasVault?: boolean }>('POST', 'send-auth/verify', { email, code }),

  me: (token: string) => request<{ account: SendOnlyAccount }>('GET', 'send-account', undefined, token),
  list: (token: string) => request<{ sends: SendOnlySummary[] }>('GET', 'send-account/sends', undefined, token),
  create: (
    token: string,
    body: { data: EncString; passwordHash: string | null; expiresInHours: number; maxViews: number | null },
  ) => request<{ send: SendOnlySummary; account: SendOnlyAccount }>('POST', 'send-account/sends', body, token),
  remove: (token: string, id: string) =>
    request<{ success: boolean }>('DELETE', `send-account/sends/${encodeURIComponent(id)}`, undefined, token),
  deleteAccount: (token: string) => request<{ success: boolean }>('DELETE', 'send-account', undefined, token),
}
