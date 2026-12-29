import { env } from '@/config/env'
import { ApiError } from './client'

/**
 * The admin console's HTTP client.
 *
 * Deliberately a SEPARATE module from `client.ts` rather than a flag on it:
 *
 *   - a different storage key, so signing out of the console does not touch a vault
 *     session and vice versa
 *   - a different refresh endpoint (`admin/auth/refresh`)
 *   - a different access-token variable, so an admin token can never be attached to a
 *     vault request by accident. The server would reject it — the two token families
 *     carry different `app` claims — but a client that can't make the mistake is
 *     better than one that gets a 403 for it.
 *
 * Same shape as the vault client otherwise: the access token lives in memory only, the
 * refresh token is the one persisted thing, and a 401/403 triggers exactly one silent
 * refresh-and-replay.
 */

const REFRESH_STORAGE_KEY = 'lisavault.admin.rt'

let accessToken: string | null = null
let refreshInFlight: Promise<boolean> | null = null
let onSessionLost: (() => void) | null = null

export const setAdminAccessToken = (token: string | null): void => {
  accessToken = token
}

export const setAdminRefreshToken = (token: string | null): void => {
  try {
    if (token) localStorage.setItem(REFRESH_STORAGE_KEY, token)
    else localStorage.removeItem(REFRESH_STORAGE_KEY)
  } catch {
    // Storage disabled (private window) — the console just won't survive a reload.
  }
}

export const getAdminRefreshToken = (): string | null => {
  try {
    return localStorage.getItem(REFRESH_STORAGE_KEY)
  } catch {
    return null
  }
}

export const clearAdminTokens = (): void => {
  accessToken = null
  setAdminRefreshToken(null)
}

export const setAdminSessionLostHandler = (handler: (() => void) | null): void => {
  onSessionLost = handler
}

/**
 * A one-purpose credential used during first-time 2FA enrolment.
 *
 * Held apart from `accessToken` because it is not a session: the server only accepts it
 * on the two enrolment routes, and keeping it in its own variable means it can never be
 * left behind and used as one.
 */
let enrolmentToken: string | null = null
export const setEnrolmentToken = (token: string | null): void => {
  enrolmentToken = token
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  auth?: boolean
  /** Send the enrolment token instead of a session token. */
  enrolment?: boolean
  signal?: AbortSignal
  _retried?: boolean
}

async function refreshAdminSession(): Promise<boolean> {
  const refreshToken = getAdminRefreshToken()
  if (!refreshToken) return false

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const response = await fetch(`${env.apiBase}admin/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        })
        if (!response.ok) return false
        const data = (await response.json()) as { accessToken: string; refreshToken: string }
        accessToken = data.accessToken
        setAdminRefreshToken(data.refreshToken)
        return true
      } catch {
        return false
      } finally {
        // Cleared next tick so everyone awaiting this promise sees the same result.
        setTimeout(() => {
          refreshInFlight = null
        }, 0)
      }
    })()
  }
  return refreshInFlight
}

export async function adminRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, enrolment = false, signal } = options

  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const bearer = enrolment ? enrolmentToken : accessToken
  if (auth && bearer) headers.Authorization = `Bearer ${bearer}`

  let response: Response
  try {
    response = await fetch(`${env.apiBase}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error
    throw new ApiError('Could not reach the server. Check your connection.', 0)
  }

  // Access tokens last 20 minutes. 403 is included for the same reason the vault client
  // includes it — an auth strategy that answers "stale credential" with 403 would
  // otherwise strand the console — but an enrolment request is never retried, because a
  // 403 there means the token is not a session and no amount of refreshing will help.
  if (
    (response.status === 401 || response.status === 403)
    && auth
    && !enrolment
    && !options._retried
  ) {
    const refreshed = await refreshAdminSession()
    if (refreshed) return adminRequest<T>(path, { ...options, _retried: true })
    clearAdminTokens()
    onSessionLost?.()
    throw new ApiError('Your console session ended. Please sign in again.', 401)
  }

  if (response.status === 204) return undefined as T

  const contentType = response.headers.get('content-type') ?? ''
  const payload = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text()

  if (!response.ok) {
    const message =
      (payload && typeof payload === 'object' && 'message' in payload
        ? String((payload as { message: unknown }).message)
        : null) ?? 'Something went wrong. Please try again.'
    throw new ApiError(message, response.status, payload)
  }

  return payload as T
}

export const adminApi = {
  get: <T>(path: string, options?: RequestOptions) =>
    adminRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    adminRequest<T>(path, { ...options, method: 'POST', body }),
}
