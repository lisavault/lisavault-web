import { create } from 'zustand'

import {
  clearAdminTokens,
  getAdminRefreshToken,
  setAdminAccessToken,
  setAdminRefreshToken,
  setEnrolmentToken,
} from '@/lib/api/admin-client'
import { adminAuthApi } from '@/lib/api/admin-endpoints'
import type { AdminProfile } from '@/types/admin'

/**
 * Console session state.
 *
 * Four states rather than the usual two, because "signed in" and "allowed to read
 * anything" are different here: an operator who has not enrolled an authenticator holds
 * an enrolment token that reaches the 2FA setup routes and nothing else.
 *
 *   loading    still working out whether a stored refresh token is any good
 *   signedOut  no session
 *   enrolling  password accepted, authenticator not yet set up
 *   signedIn   full session
 *
 * Kept entirely separate from the vault's `session` store: different tokens, different
 * storage key, different lifecycle. Signing out of one must not touch the other.
 */

type AdminStatus = 'loading' | 'signedOut' | 'enrolling' | 'signedIn'

interface AdminSessionState {
  status: AdminStatus
  admin: AdminProfile | null
  bootstrap: () => Promise<void>
  applySession: (payload: { accessToken: string; refreshToken: string; admin: AdminProfile }) => void
  beginEnrolment: (enrolmentToken: string, admin: AdminProfile) => void
  signOut: () => Promise<void>
  setAdmin: (admin: AdminProfile) => void
}

export const useAdminSessionStore = create<AdminSessionState>((set) => ({
  status: 'loading',
  admin: null,

  /**
   * Restore a session from the stored refresh token.
   *
   * `me()` is called with no access token in memory, so it comes back 401 and the
   * client's own refresh-and-replay does the work. That is deliberate: one code path
   * for "token expired mid-session" and "page was just reloaded" means the reload case
   * cannot rot unnoticed.
   */
  bootstrap: async () => {
    if (!getAdminRefreshToken()) {
      set({ status: 'signedOut', admin: null })
      return
    }
    try {
      const { admin } = await adminAuthApi.me()
      set({ status: 'signedIn', admin })
    } catch {
      clearAdminTokens()
      set({ status: 'signedOut', admin: null })
    }
  },

  applySession: ({ accessToken, refreshToken, admin }) => {
    setAdminAccessToken(accessToken)
    setAdminRefreshToken(refreshToken)
    setEnrolmentToken(null)
    set({ status: 'signedIn', admin })
  },

  beginEnrolment: (enrolmentToken, admin) => {
    // Deliberately NOT persisted. It is a one-purpose credential valid for ten minutes;
    // writing it to storage would leave a stale one behind for the next visitor to this
    // browser to find.
    setEnrolmentToken(enrolmentToken)
    set({ status: 'enrolling', admin })
  },

  signOut: async () => {
    const refreshToken = getAdminRefreshToken()
    // Retire the refresh token server-side, best effort. A failure here (offline, dead
    // token) must not stop the local sign-out — leaving the UI signed in because the
    // network was down is the worse outcome.
    if (refreshToken) await adminAuthApi.logout(refreshToken).catch(() => undefined)
    clearAdminTokens()
    setEnrolmentToken(null)
    set({ status: 'signedOut', admin: null })
  },

  setAdmin: (admin) => set({ admin }),
}))
