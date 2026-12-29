import { env } from '@/config/env'

/**
 * The HTTP client.
 *
 * Responsibilities, deliberately few:
 *   - hold the short-lived access token in MEMORY only
 *   - silently refresh it once on a 401, and replay the request
 *   - turn the server's { message } error shape into a thrown ApiError
 *
 * ── why the access token is not in localStorage ─────────────────
 * Anything in localStorage is readable by any script that manages to run on the page.
 * The access token lives in a module-scoped variable that dies with the tab; the
 * refresh token is the one persisted thing, and it is useless on its own — it yields a
 * session, never the vault, which needs the master password the server has never seen.
 */

export class ApiError extends Error {
  status: number
  details?: unknown

  constructor(message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
  }
}

const REFRESH_STORAGE_KEY = 'bitsaver.rt'

let accessToken: string | null = null
/**
 * How a refresh ended. Only `rejected` (the server said no) ends the session; a refresh
 * that could not reach the server, or met a 5xx during a deploy, keeps it (audit 2026-12-28:
 * every one of those used to sign the user out and lose any open edit).
 */
type RefreshResult = 'ok' | 'rejected' | 'unreachable'

/** De-duplicates concurrent refreshes in this tab: ten parallel 401s must not mint ten sessions. */
let refreshInFlight: Promise<RefreshResult> | null = null
let onSessionLost: (() => void) | null = null

export const setAccessToken = (token: string | null): void => {
  accessToken = token
}

export const getAccessToken = (): string | null => accessToken

/**
 * The refresh token is persisted so a reload doesn't force a re-login. It is rotated on
 * every use, so a copy stolen from disk stops working the moment the real client
 * refreshes. Cleared by lock-and-sign-out.
 */
export const setRefreshToken = (token: string | null): void => {
  try {
    if (token) localStorage.setItem(REFRESH_STORAGE_KEY, token)
    else localStorage.removeItem(REFRESH_STORAGE_KEY)
  } catch {
    // Private browsing with storage disabled — sessions just won't survive a reload.
  }
}

export const getRefreshToken = (): string | null => {
  try {
    return localStorage.getItem(REFRESH_STORAGE_KEY)
  } catch {
    return null
  }
}

/** Called when refreshing fails, so the app can drop to the login screen. */
export const setSessionLostHandler = (handler: (() => void) | null): void => {
  onSessionLost = handler
}

export const clearTokens = (): void => {
  accessToken = null
  setRefreshToken(null)
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  /**
   * Raw bytes to send instead of JSON — attachment ciphertext. Kept on THIS client
   * rather than in a separate uploader so a 25 MB upload that meets an expired token
   * refreshes and replays exactly like every other request. The bytes are already in
   * memory, so replaying costs nothing.
   */
  rawBody?: Uint8Array
  /** Content-Type for a raw body. Must not be application/json — see below. */
  contentType?: string
  /** 'bytes' returns a Uint8Array instead of parsed JSON. */
  responseType?: 'json' | 'bytes'
  /** Skips both the Authorization header and the refresh-and-retry dance. */
  auth?: boolean
  signal?: AbortSignal
  /** Internal: set on the replayed request so a failure can't loop. */
  _retried?: boolean
}

async function refreshOnce(refreshToken: string): Promise<RefreshResult | { retryWith: string }> {
  let response: Response
  try {
    response = await fetch(`${env.apiBase}auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
  } catch {
    return 'unreachable'
  }
  if (response.ok) {
    const data = (await response.json()) as { accessToken: string; refreshToken: string }
    accessToken = data.accessToken
    setRefreshToken(data.refreshToken)
    return 'ok'
  }
  // A server error or rate limit is not a verdict on the session.
  if (response.status >= 500 || response.status === 429) return 'unreachable'
  // Refused. But the refresh token is shared by every tab and rotated on each use: if another
  // tab rotated it while this request was in flight, ours was retired by THAT — not dead.
  // Retry with the newer one rather than clearing it out from under the other tab.
  const current = getRefreshToken()
  if (current && current !== refreshToken) return { retryWith: current }
  return 'rejected'
}

/**
 * Refresh the session. Single-flight in this tab, and serialised ACROSS tabs with the Web
 * Locks API where the browser has it — two tabs refreshing the same rotating token at the
 * same moment used to sign both out (one wins, the loser cleared the winner's new token).
 */
async function refreshSession(): Promise<RefreshResult> {
  if (!getRefreshToken()) return 'rejected'

  if (!refreshInFlight) {
    const run = async (): Promise<RefreshResult> => {
      // Read inside the lock: another tab may have rotated it while we waited.
      let token = getRefreshToken()
      if (!token) return 'rejected'
      let result = await refreshOnce(token)
      if (typeof result === 'object') {
        token = result.retryWith
        result = await refreshOnce(token)
        if (typeof result === 'object') result = 'rejected'
      }
      return result
    }
    refreshInFlight = (async () => {
      try {
        const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
        return locks ? await locks.request('lisavault-refresh', run) : await run()
      } finally {
        // Cleared on the next tick so callers awaiting this promise all see the result.
        setTimeout(() => {
          refreshInFlight = null
        }, 0)
      }
    })()
  }

  return refreshInFlight
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, rawBody, contentType, responseType, auth = true, signal } = options

  const headers: Record<string, string> = {}
  if (rawBody !== undefined) {
    // application/octet-stream deliberately: the server's global express.json() caps
    // bodies at 2 MB and only parses application/json, so anything else passes through
    // untouched to a route-level raw parser. That is what lets a 25 MB upload work
    // without changing a shared, TIER-1 file.
    headers['Content-Type'] = contentType ?? 'application/octet-stream'
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`
  // Labels the session in the user's device list. Best-effort, never trusted.
  headers['X-Device-Name'] = describeDevice()

  let response: Response
  try {
    response = await fetch(`${env.apiBase}${path}`, {
      method,
      headers,
      body:
        rawBody !== undefined
          ? (rawBody.slice().buffer as ArrayBuffer)
          : body === undefined
            ? undefined
            : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error
    throw new ApiError('Could not reach the server. Check your connection.', 0)
  }

  // Access token expired (they last 30 minutes) — refresh once and replay.
  //
  // 403 counts as a rejected session, not just 401. The server's older auth strategy
  // answered a failed jwt.verify with 403, so an expired token produced "Forbidden:
  // Invalid or expired token" instead of a silent refresh — which is precisely what a
  // returning user hits: lock at 15 minutes idle, unlock (client-side only, no round
  // trip, so nothing renews the token), then the first vault sync fails. A reload
  // masked it, because with no token in memory the request went out unauthenticated
  // and came back 401, which DID refresh. Safe to treat both alike: bitsaver's only
  // 403s come from the auth strategy, plan gating is 402, and `_retried` bounds it to
  // one extra attempt.
  if ((response.status === 401 || response.status === 403) && auth && !options._retried) {
    const refreshed = await refreshSession()
    if (refreshed === 'ok') {
      return apiRequest<T>(path, { ...options, _retried: true })
    }
    if (refreshed === 'unreachable') {
      // Keep the session: the next request (or Retry) refreshes again.
      throw new ApiError('Could not reach the server. Check your connection.', 0)
    }
    clearTokens()
    onSessionLost?.()
    throw new ApiError('Your session expired. Please sign in again.', 401)
  }

  if (response.status === 204) return undefined as T

  const responseContentType = response.headers.get('content-type') ?? ''

  // Binary responses (attachment ciphertext) never go through the JSON/text path —
  // decoding 25 MB of ciphertext as UTF-8 would corrupt it beyond recognition.
  if (responseType === 'bytes' && response.ok) {
    return new Uint8Array(await response.arrayBuffer()) as T
  }

  const payload = responseContentType.includes('application/json')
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

export const api = {
  get: <T>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  /** Raw bytes up, e.g. attachment ciphertext. */
  putBytes: <T>(path: string, bytes: Uint8Array, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'PUT', rawBody: bytes }),
  /** Raw bytes down. */
  getBytes: (path: string, options?: RequestOptions) =>
    apiRequest<Uint8Array>(path, { ...options, method: 'GET', responseType: 'bytes' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  delete: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'DELETE', body }),
}

/** A short human label for this browser, shown in Settings → Devices. */
function describeDevice(): string {
  const ua = navigator.userAgent
  const browser =
    /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : /Firefox\//.test(ua) ? 'Firefox'
    : 'Browser'

  const platform =
    /iPhone|iPad/.test(ua) ? 'iOS'
    : /Android/.test(ua) ? 'Android'
    : /Mac OS X/.test(ua) ? 'macOS'
    : /Windows/.test(ua) ? 'Windows'
    : /Linux/.test(ua) ? 'Linux'
    : ''

  return platform ? `${browser} on ${platform}` : browser
}
