/**
 * Trust-on-first-use pinning for the account's KDF.
 *
 * ── the problem ──────────────────────────────────────────────────────────────
 * `auth/prelogin` is necessarily unauthenticated: on a fresh client we cannot derive
 * anything until we know whether this account is Argon2id or PBKDF2, and only the server
 * knows. But that means the parameters of the computation we perform ON THE SECRET are
 * chosen by an untrusted party, and `authHash` is on the wire before the wrapped key
 * comes back — so a downgrade is not detectable by the unwrap failing. It has already
 * been sent.
 *
 * `KDF_BOUNDS` in `kdf.ts` refuses parameters the server would never have accepted at
 * registration, which kills the catastrophic case (PBKDF2 with 1 iteration). It cannot
 * kill the subtle one: Argon2id-64MiB → PBKDF2-300k is a downgrade between two entirely
 * legitimate configurations, and no stateless rule can tell that apart from an account
 * that genuinely uses PBKDF2.
 *
 * ── what pinning does, and does not do ───────────────────────────────────────
 * After a derivation is PROVEN correct — the wrapped vault key actually opened, which a
 * lying server cannot fake, because it does not have the key — we record the parameters
 * for that account. From then on, a prelogin answer that is weaker than the pin is
 * refused before the master password is fed to anything.
 *
 * ⚠️ It does NOT close the first-login window on a device that has never seen the
 * account: there is nothing to compare against yet. That is inherent to trust-on-first-
 * use. What it converts is a *silent, permanent* downgrade into a *one-shot* one that
 * any device with existing state will refuse and surface. Combined with the bounds
 * check, the worst a hostile server can extract from a fresh device is PBKDF2-300k
 * rather than a single SHA-256 pass.
 *
 * The real fix for the whole class is an augmented PAKE (OPAQUE), where no
 * password-derived value ever leaves the client and there is nothing to harvest. That is
 * a protocol change, not a patch.
 *
 * ── storage is injected ──────────────────────────────────────────────────────
 * The policy below is pure so that the web app (localStorage), the extension
 * (chrome.storage.local) and Android (encrypted prefs) all apply IDENTICAL rules over
 * different stores. Keep it that way: a rule that lives in three copies drifts.
 */

import type { KdfParams, KdfType } from './kdf'

/** What a stored pin looks like. Deliberately just the parameters — no secrets. */
export interface PinnedKdf {
  type: KdfType
  iterations: number
  memory: number
  parallelism: number
}

export const pinOf = (kdf: KdfParams): PinnedKdf => ({
  type: kdf.type,
  iterations: kdf.iterations,
  memory: kdf.memory,
  parallelism: kdf.parallelism,
})

/**
 * Argon2id is strictly stronger than PBKDF2 for our purposes: it is memory-hard, which
 * is the property that denies an attacker cheap GPU parallelism. So a move from Argon2id
 * to PBKDF2 is always a downgrade, whatever the iteration counts say.
 */
const STRENGTH: Record<KdfType, number> = { pbkdf2: 0, argon2id: 1 }

/**
 * Is `offered` weaker than `pinned`?
 *
 * Equal is fine. STRONGER IS FINE — a legitimate upgrade (we raise the defaults, or an
 * account moves off the low-memory fallback) must not lock anybody out, which is the
 * failure mode that would make this feature worse than the hole it closes.
 *
 * Within a type, "weaker" means any cost parameter reduced. Argon2id compares memory
 * first because that is the parameter doing the real work.
 */
export function isKdfDowngrade(pinned: PinnedKdf, offered: KdfParams): boolean {
  if (STRENGTH[offered.type] < STRENGTH[pinned.type]) return true
  if (STRENGTH[offered.type] > STRENGTH[pinned.type]) return false

  if (offered.type === 'pbkdf2') return offered.iterations < pinned.iterations

  return (
    offered.memory < pinned.memory
    || offered.iterations < pinned.iterations
    || offered.parallelism < pinned.parallelism
  )
}

/** Human-readable, for an error a user might actually see and report. */
export const describeKdf = (kdf: KdfParams | PinnedKdf): string =>
  kdf.type === 'pbkdf2'
    ? `PBKDF2 (${kdf.iterations.toLocaleString()} iterations)`
    : `Argon2id (${kdf.memory / 1024} MiB, ${kdf.iterations} passes)`

export class KdfDowngradeError extends Error {
  constructor(pinned: PinnedKdf, offered: KdfParams) {
    super(
      `Refusing to sign in: this device has previously unlocked this account with `
        + `${describeKdf(pinned)}, but the server now says ${describeKdf(offered)}, which is weaker. `
        + `Your master password has NOT been sent. This can mean the connection is being `
        + `tampered with — try a trusted network, and contact support if it persists.`,
    )
    this.name = 'KdfDowngradeError'
  }
}

/**
 * Gate a prelogin answer against whatever this device already knows.
 *
 * 🔴 Call this BEFORE the master password is fed to any derivation. Its whole value is
 * that nothing leaves the device when it throws.
 */
export function assertNotDowngrade(pinned: PinnedKdf | null, offered: KdfParams): void {
  if (pinned && isKdfDowngrade(pinned, offered)) throw new KdfDowngradeError(pinned, offered)
}

/**
 * The parameters a prelogin answer and the subsequent session response must agree on.
 *
 * On an honest server these are always the same value from the same record. A mismatch
 * means one of the two was tampered with, and it is worth refusing to PIN in that case —
 * pinning a value we already distrust would poison the very state this module relies on.
 * It is a weak signal (an attacker who downgrades both is consistent) and it arrives
 * after `authHash` has gone out, so it is a tripwire, not a defence.
 */
export const kdfMatches = (a: KdfParams, b: KdfParams): boolean =>
  a.type === b.type
  && a.iterations === b.iterations
  && a.memory === b.memory
  && a.parallelism === b.parallelism

/**
 * Raised when the prelogin answer and the session response disagree.
 *
 * 🔴 This is the ONLY signal available on a device with no pin — the case
 * trust-on-first-use cannot protect. It arrives after `authHash` has been sent, so it
 * prevents nothing; what it does is stop the attack being SILENT.
 *
 * Without it the downgrade succeeds invisibly: the client derives `authHash` under the
 * weak parameters the server asked for, sends it, and then unwraps the vault perfectly
 * using the true parameters in the session response. The user signs in, notices nothing,
 * and an attacker walks away with a cheaply-crackable hash of their master password.
 *
 * So we refuse the session and say plainly that the master password should be changed.
 * On an honest server these two values are the same field of the same record read twice
 * — `changeMasterPassword` preserves an account's KDF, so there is no legitimate path
 * that makes them differ.
 */
export class KdfMismatchError extends Error {
  constructor(prelogin: KdfParams, session: KdfParams) {
    super(
      `Sign-in aborted: the server said this account uses ${describeKdf(prelogin)} before `
        + `authentication, then ${describeKdf(session)} after. Those must be the same value, so `
        + `the connection may have been tampered with. Your vault was NOT opened. Sign in from a `
        + `trusted network and CHANGE YOUR MASTER PASSWORD — a weakened hash of it may have been `
        + `disclosed.`,
    )
    this.name = 'KdfMismatchError'
  }
}

/**
 * Assert the two server-asserted parameter sets agree. Call after the unwrap, before the
 * session is applied.
 */
export function assertKdfConsistent(prelogin: KdfParams, session: KdfParams): void {
  if (!kdfMatches(prelogin, session)) throw new KdfMismatchError(prelogin, session)
}
