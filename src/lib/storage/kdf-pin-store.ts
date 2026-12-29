/**
 * Removes the KDF pins this browser used to keep. Nothing writes them any more.
 *
 * ── why they existed, and why they don't ─────────────────────────────────────
 * When the KDF was per-account, a client had to ask the unauthenticated `prelogin`
 * which one to use, and pinning the proven answer was how a later downgrade was caught.
 * Since `ACCOUNT_KDF`, there is one configuration and `accountKdf()` refuses anything
 * else — a strictly stronger rule that does not need per-account history. The pin could
 * no longer fire.
 *
 * 🔴 It was also the ONLY thing on this origin writing an email address into
 * `localStorage`, and it deliberately survived sign-out so the next sign-in was
 * protected. Correct while it did something; once it did nothing it was just a plaintext
 * list of everyone who had signed in on this computer, outliving the sign-out that a
 * user reasonably expects to clear their traces. Dead state with a privacy cost is worse
 * than no state.
 *
 * This purge runs once at startup and can be deleted after a release or two, when no
 * browser is still carrying keys written by the version that made them.
 */

const KEY_PREFIX = 'lisavault.kdf-pin.'

export function purgeLegacyKdfPins(): void {
  try {
    const stale: string[] = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (key?.startsWith(KEY_PREFIX)) stale.push(key)
    }
    // Collected first, then removed: removing during the walk reindexes it and skips keys.
    for (const key of stale) localStorage.removeItem(key)
  } catch {
    /* storage unavailable — nothing to clean up */
  }
}
