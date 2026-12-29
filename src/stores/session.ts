import { create } from 'zustand'

import { forgetSeenRevisions } from '@/lib/storage/item-revisions'
import {
  ApiError,
  clearTokens,
  getRefreshToken,
  setAccessToken,
  setRefreshToken,
} from '@/lib/api/client'
import { authApi, accountApi, type SessionResponse } from '@/lib/api/endpoints'
import { computeAuthHash, unlockVaultKey } from '@/lib/crypto'
import { accountKdf } from '@/lib/crypto/kdf'
import { forgetVaultKey, isSharedDevice, recallVaultKey, rememberMinutesFor, rememberVaultKey } from '@/lib/storage/device-key'
import type { KeyBundle, Profile } from '@/types/vault'

/**
 * Session and lock state.
 *
 * Three states, and the middle one is the interesting one:
 *
 *   signedOut  no session at all → the marketing site or the login screen
 *   locked     valid session, but no vault key in memory → the unlock screen
 *   unlocked   vault key held in memory → the app
 *
 * "Locked" is what separates a password manager from an ordinary app. Being signed in
 * is not enough to read anything: the key that decrypts the vault exists only in this
 * store, only while unlocked, and is dropped on lock. Nothing persisted anywhere can
 * bring it back — only the master password can, or an explicit "stay unlocked on this
 * device" opt-in.
 *
 * The vault key is deliberately NOT part of any persisted state, and this store is not
 * wrapped in zustand's persist middleware. Do not add it.
 */

/**
 * `unreachable` (audit 2026-12-28): a session exists on this device but the server could
 * not be reached at startup (offline, or a deploy in progress). The session is KEPT and the
 * app offers Retry — it used to sign the user out and forget the remembered key.
 */
export type SessionStatus = 'loading' | 'signedOut' | 'locked' | 'unlocked' | 'unreachable'

interface SessionState {
  status: SessionStatus
  profile: Profile | null
  keys: KeyBundle | null
  /** The vault key. In memory only, for as long as the vault is unlocked. */
  vaultKey: CryptoKey | null
  /** Set when a lock was automatic, so the unlock screen can explain why. */
  lockReason: 'idle' | 'hidden' | 'manual' | null

  bootstrap: () => Promise<void>
  applySession: (response: SessionResponse, vaultKey: CryptoKey) => void
  unlock: (masterPassword: string) => Promise<void>
  /** `broadcast: false` = this lock came FROM another tab; don't announce it again. */
  lock: (reason?: SessionState['lockReason'], options?: { broadcast?: boolean }) => Promise<void>
  signOut: (options?: { broadcast?: boolean }) => Promise<void>
  refreshProfile: () => Promise<void>
  setProfile: (profile: Profile) => void
}

/** Keep the vault key for the idle-timer window, unless this is a shared computer. */
async function keepForRefresh(vaultKey: CryptoKey, profile: Profile): Promise<void> {
  const minutes = rememberMinutesFor(profile.prefs?.autoLockMinutes, isSharedDevice())
  if (minutes > 0) await rememberVaultKey(vaultKey, profile.email, minutes).catch(() => {})
  else await forgetVaultKey().catch(() => {})
}

/**
 * The same channel the auto-lock hook uses. Lock and sign-out are announced from the store
 * itself, so EVERY path (Lock button, command palette, settings, session lost) reaches the
 * other tabs — and sign-out is heard even by a tab that is locked.
 */
const sessionChannel: BroadcastChannel | null =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('lisavault-lock') : null
// Node (the build's prerender, tests) has BroadcastChannel too, and an open one keeps the
// process alive for ever — the build printed "done" and never exited (found 2026-12-28).
// `unref` exists only in Node; browsers don't have it, so this is a no-op there.
;(sessionChannel as unknown as { unref?: () => void } | null)?.unref?.()

export const useSessionStore = create<SessionState>((set, get) => ({
  status: 'loading',
  profile: null,
  keys: null,
  vaultKey: null,
  lockReason: null,

  /**
   * Runs once at startup. Restores the session from the refresh token, then tries to
   * restore the vault key from this device if the user opted into that. Otherwise the
   * app lands on the unlock screen — signed in, but blind.
   */
  bootstrap: async () => {
    if (!getRefreshToken()) {
      set({ status: 'signedOut' })
      return
    }
    set({ status: 'loading' })

    try {
      // Any authenticated call triggers the client's silent refresh.
      const { profile, keys } = await accountApi.profile()
      const rememberedKey = await recallVaultKey(profile.email)

      set({
        profile,
        keys,
        vaultKey: rememberedKey,
        status: rememberedKey ? 'unlocked' : 'locked',
        lockReason: null,
      })
    } catch (error) {
      // Only a refused session ends it. Offline, a 5xx during a deploy, or a rate limit
      // keeps the tokens and the remembered key: Retry (or the next visit) picks up again.
      if (error instanceof ApiError && (error.status === 0 || error.status >= 500 || error.status === 429)) {
        set({ status: 'unreachable' })
        return
      }
      clearTokens()
      await forgetVaultKey()
      set({ status: 'signedOut', profile: null, keys: null, vaultKey: null })
    }
  },

  applySession: (response, vaultKey) => {
    setAccessToken(response.accessToken)
    setRefreshToken(response.refreshToken)
    void keepForRefresh(vaultKey, response.profile)
    set({
      profile: response.profile,
      keys: response.keys,
      vaultKey,
      status: 'unlocked',
      lockReason: null,
    })
  },

  /**
   * Unlock with the master password. Unless this browser is marked as a shared computer,
   * the key is also kept for the idle-timer window so a refresh doesn't lock the vault
   * (see lib/storage/device-key.ts for the tradeoff).
   */
  unlock: async (masterPassword) => {
    const { profile, keys } = get()
    if (!profile || !keys) throw new Error('No session to unlock.')

    // Throws if the password is wrong: AES-GCM authentication fails, and there is
    // nothing else to check. No round trip, no way to probe the server for guesses.
    const vaultKey = await unlockVaultKey(
      profile.email,
      masterPassword,
      keys.protectedSymmetricKey,
      accountKdf(profile.kdf),
    )

    await keepForRefresh(vaultKey, profile)

    set({ vaultKey, status: 'unlocked', lockReason: null })
  },

  /**
   * Lock: drop the key and every decrypted item. The session survives, so unlocking
   * again needs only the master password, not a full sign-in.
   */
  lock: async (reason = 'manual', { broadcast = true } = {}) => {
    const wasUnlocked = get().status === 'unlocked'
    await forgetVaultKey()
    set({ vaultKey: null, status: 'locked', lockReason: reason })

    // Clear decrypted items too. Imported lazily to keep these two stores independent.
    const { useVaultStore } = await import('./vault')
    useVaultStore.getState().clear()

    // Every tab locks together — the Lock button included, not only the idle timer (audit
    // 2026-12-28). A tab that was already locked does not re-announce, so tabs can't ping-pong.
    if (broadcast && wasUnlocked) sessionChannel?.postMessage('lock')
  },

  signOut: async ({ broadcast = true } = {}) => {
    const refreshToken = getRefreshToken()
    if (refreshToken) await authApi.logout(refreshToken).catch(() => {})

    await forgetVaultKey()
    clearTokens()
    forgetSeenRevisions()

    const { useVaultStore } = await import('./vault')
    useVaultStore.getState().clear()

    set({ status: 'signedOut', profile: null, keys: null, vaultKey: null, lockReason: null })
    // Sign-out in one tab signs out every tab (they share the refresh token anyway).
    if (broadcast) sessionChannel?.postMessage('signout')
  },

  refreshProfile: async () => {
    const { profile, keys } = await accountApi.profile()
    set({ profile, keys })
  },

  setProfile: (profile) => set({ profile }),
}))

/**
 * Re-derive the credential the server checks, for actions that require proving the
 * master password again (changing it, disabling 2FA, deleting the account).
 *
 * We never keep the master password around, so these flows ask for it once more. That
 * is a feature: re-authentication before a destructive act.
 */
export async function proveMasterPassword(masterPassword: string): Promise<string> {
  const { profile } = useSessionStore.getState()
  if (!profile) throw new Error('Not signed in.')

  // 🔴 The SECOND place a password-derived value is computed under server-supplied
  // parameters and then SENT — being post-authentication does not help, the session
  // response is still the server talking. `accountKdf` refuses anything but the constant.

  return computeAuthHash(profile.email, masterPassword, accountKdf(profile.kdf))
}

sessionChannel?.addEventListener('message', (event) => {
  const state = useSessionStore.getState()
  // A remote LOCK is handled by the auto-lock hook (it runs in every unlocked tab).
  if (event.data === 'signout' && state.status !== 'signedOut') void state.signOut({ broadcast: false })
})
