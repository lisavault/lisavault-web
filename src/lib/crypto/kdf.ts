import { argon2id } from 'hash-wasm'
import { bytesToBase64, utf8ToBytes } from './encoding'

/**
 * Key derivation.
 *
 * Argon2id is the default: memory-hard, so an attacker with a GPU farm gains far less
 * than they would against PBKDF2. 64 MiB / 3 passes / 4 lanes takes roughly half a
 * second in a desktop browser — slow enough to hurt an offline cracker, fast enough
 * that unlocking doesn't feel broken.
 *
 * Every ACCOUNT uses Argon2id with the fixed `ACCOUNT_KDF` below. PBKDF2-SHA256 is still
 * implemented (bounded to at least 300k iterations) because an encrypted export file
 * carries its own settings in its header and a file may name it.
 */

export type KdfType = 'argon2id' | 'pbkdf2'

export interface KdfParams {
  type: KdfType
  iterations: number
  memory: number
  parallelism: number
}

export const DEFAULT_KDF: KdfParams = {
  type: 'argon2id',
  iterations: 3,
  memory: 65536, // KiB = 64 MiB
  parallelism: 4,
}

/** Exact equality across every parameter. */
export const sameKdf = (a: KdfParams, b: KdfParams): boolean =>
  a.type === b.type
  && a.iterations === b.iterations
  && a.memory === b.memory
  && a.parallelism === b.parallelism

/**
 * Thrown when the server states account parameters that are not the ones every account
 * uses. Never a credentials problem.
 */
export class KdfAssertionError extends Error {
  constructor(asserted: KdfParams) {
    super(
      `Sign-in aborted: this account is expected to use Argon2id `
        + `(${ACCOUNT_KDF.memory / 1024} MiB, ${ACCOUNT_KDF.iterations} passes), but the server `
        + `states ${asserted.type} (iterations=${asserted.iterations}, memory=${asserted.memory}). `
        + `Your master password has NOT been sent. If this persists on a trusted network, `
        + `contact support — do not keep retrying.`,
    )
    this.name = 'KdfAssertionError'
  }
}

/**
 * 🔴 THE KDF IS A CONSTANT, NOT A SERVER-SUPPLIED VALUE.
 *
 * This is the structural fix for the downgrade attack reported 2026-09-08. The bug was
 * possible only because the KDF was PER-ACCOUNT: a fresh client could not know which one
 * an account used, so it had to ask the unauthenticated `auth/prelogin`, and `authHash`
 * then went out under whatever the server said. Bounds and trust-on-first-use pinning
 * both *detect* a bad answer; neither can help a device that has never seen the account,
 * because it has nothing to compare against.
 *
 * Removing the choice removes the question. Every account uses `ACCOUNT_KDF`, every
 * client has it compiled in, and the server's answer is now only ever a CROSS-CHECK —
 * never an input to a computation on the master password. There is nothing left to
 * downgrade, including on a brand-new device.
 *
 * ⚠️ Deliberately throws rather than silently ignoring a mismatch. Today the only way to
 * see one is a lying server (every account was created under these parameters). If
 * a genuine legacy account ever turns up, it must surface as a support conversation, not
 * as a silent lockout — and certainly not as a silent downgrade.
 *
 * ⚠️ This is for ACCOUNTS ONLY. An encrypted export archive carries its own parameters in
 * its header and must keep being read from there, or a backup written under different
 * settings becomes unopenable. The export and import code must NOT call this.
 *
 * ⚠️ If a future parameter raise makes this per-account again, the pinning in `kdf-pin.ts`
 * becomes load-bearing once more. Version the set and let the client choose from its own
 * list — never let the server name arbitrary values.
 */
export const ACCOUNT_KDF: KdfParams = DEFAULT_KDF

export function accountKdf(asserted?: KdfParams | null): KdfParams {
  if (asserted && !sameKdf(asserted, ACCOUNT_KDF)) throw new KdfAssertionError(asserted)
  return ACCOUNT_KDF
}

/**
 * The bounds a KDF answer must satisfy before we will run it.
 *
 * 🔴 THE PARAMETERS ARE AN UNTRUSTED INPUT. `auth/prelogin` is unauthenticated, so on a
 * fresh client the server tells us which KDF this account uses *before* we derive
 * anything and *before* `authHash` goes out. A hostile or compromised server that
 * answered `{ type: 'pbkdf2', iterations: 1 }` would have us hand it a salted single
 * SHA-256 of the master password — offline-crackable in real time — and the wrapped key
 * failing to open afterwards is far too late, because the hash has already been sent.
 *
 * These numbers are not invented: they are exactly the bounds the server enforces at
 * REGISTRATION. So the rule is simply "refuse
 * to derive under parameters the server would never have accepted when the account was
 * created" — which cannot lock out any legitimately registered account, and is why the
 * floor is 16 MiB / 300k rather than today's 64 MiB / 600k defaults.
 *
 * The CEILING matters too, and for a different reason: an absurd `memory` is a denial of
 * service against the user's own browser. The server bounds it at registration; nothing
 * bounded it at login until now.
 *
 * ⚠️ This is a floor, not a complete defence. Argon2id → PBKDF2-300k is a downgrade
 * between two *legitimate* configurations, so no stateless check can catch it. That is
 * what the pinning in `kdf-pin.ts` is for. The two are complementary: the floor protects
 * a device that has never seen this account, pinning protects every login after the
 * first.
 */
export const KDF_BOUNDS = {
  argon2id: {
    iterations: { min: 2, max: 10 },
    memory: { min: 16384, max: 1048576 }, // KiB
    parallelism: { min: 1, max: 16 },
  },
  pbkdf2: {
    iterations: { min: 300000, max: 5000000 },
  },
} as const

/**
 * Thrown when the server asserts KDF parameters we refuse to run. Never a credentials
 * problem — callers must NOT report it as an incorrect password.
 */
export class KdfRejectedError extends Error {
  constructor(message: string) {
    super(`${message} This is not a problem with your master password.`)
    this.name = 'KdfRejectedError'
  }
}

const within = (value: number, bound: { min: number; max: number }): boolean =>
  Number.isFinite(value) && value >= bound.min && value <= bound.max

/**
 * Refuse KDF parameters outside the bounds above. Called from `deriveMasterKey`, which
 * is the single place every password-derived value on every client passes through.
 */
export function assertKdfWithinBounds(kdf: KdfParams): void {
  if (kdf.type === 'pbkdf2') {
    if (!within(kdf.iterations, KDF_BOUNDS.pbkdf2.iterations)) {
      throw new KdfRejectedError(
        `Refusing to sign in: the server asked for PBKDF2 with ${kdf.iterations} iterations, `
          + `outside the permitted ${KDF_BOUNDS.pbkdf2.iterations.min}–${KDF_BOUNDS.pbkdf2.iterations.max}.`,
      )
    }
    return
  }

  if (kdf.type !== 'argon2id') {
    throw new KdfRejectedError(`Refusing to sign in: unknown key-derivation function "${kdf.type}".`)
  }

  const b = KDF_BOUNDS.argon2id
  if (!within(kdf.iterations, b.iterations) || !within(kdf.memory, b.memory)
    || !within(kdf.parallelism, b.parallelism)) {
    throw new KdfRejectedError(
      `Refusing to sign in: the server asked for Argon2id with iterations=${kdf.iterations}, `
        + `memory=${kdf.memory} KiB, parallelism=${kdf.parallelism}, outside the permitted range.`,
    )
  }
}

export const PBKDF2_KDF: KdfParams = {
  type: 'pbkdf2',
  iterations: 600000,
  memory: 0,
  parallelism: 0,
}

/**
 * The per-account salt.
 *
 * Derived from the email rather than stored: the client must be able to compute it
 * before it has fetched anything, and it only needs to be unique per account, not
 * secret. Namespaced so a hash from some other system can never collide with ours.
 */
export const saltForEmail = (email: string): Uint8Array =>
  utf8ToBytes(`bitsaver:${email.trim().toLowerCase()}`)

/**
 * masterKey = KDF(masterPassword, salt = derived from email)
 *
 * This is the root of everything. It never leaves this device, is never stored, and is
 * held only as long as it takes to derive the two things below.
 */
export async function deriveMasterKey(
  masterPassword: string,
  email: string,
  kdf: KdfParams = DEFAULT_KDF,
): Promise<Uint8Array> {
  // Every password-derived value on every client — authHash, the vault key, the export
  // key — funnels through here, so this is the one place the check has to be.
  assertKdfWithinBounds(kdf)

  const salt = saltForEmail(email)

  if (kdf.type === 'pbkdf2') {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      utf8ToBytes(masterPassword) as BufferSource,
      'PBKDF2',
      false,
      ['deriveBits'],
    )
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: salt as BufferSource, iterations: kdf.iterations, hash: 'SHA-256' },
      baseKey,
      256,
    )
    return new Uint8Array(bits)
  }

  try {
    const hash = await argon2id({
      password: masterPassword,
      salt,
      parallelism: kdf.parallelism,
      iterations: kdf.iterations,
      memorySize: kdf.memory,
      hashLength: 32,
      outputType: 'binary',
    })
    return new Uint8Array(hash)
  } catch (error) {
    // Argon2id runs as WebAssembly. The usual reason this fails has nothing to do with
    // the password: a Content-Security-Policy whose `script-src` omits
    // 'wasm-unsafe-eval' makes the browser refuse to instantiate the module. Reported
    // as "check your email and master password", that would send people to re-check
    // credentials that are perfectly correct.
    //
    // Rethrow as something unmistakable so it can never be mistaken for a bad password.
    const detail = error instanceof Error ? error.message : String(error)
    throw new KdfUnavailableError(
      'Could not run the key derivation needed to unlock your vault. '
        + "This browser blocked WebAssembly — usually a Content-Security-Policy missing \"wasm-unsafe-eval\". "
        + `(${detail})`,
    )
  }
}

/**
 * Thrown when the KDF itself cannot run — an environment problem, never a credentials
 * problem. Callers must NOT report this as an incorrect password.
 */
export class KdfUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'KdfUnavailableError'
  }
}

/**
 * authHash = PBKDF2-SHA256(masterKey, salt = masterPassword, 1 iteration)
 *
 * This is the only password-derived value the server ever sees, and it is a dead end:
 * a single PBKDF2 pass keyed by the master key, which the server does not have. The
 * server bcrypts it again before storage.
 *
 * ⚠️ "Dead end" holds only while the KDF parameters are honest. The cost of cracking
 * this value is entirely set by `deriveMasterKey`, and on a fresh client those params
 * come from an unauthenticated server response. See `KDF_BOUNDS` above and
 * `kdf-pin.ts`; do not read this paragraph as "a lying server learns nothing".
 *
 * One iteration is deliberate and matches Bitwarden's design — the expensive work
 * already happened in deriveMasterKey. This step exists to produce a value that is
 * *different from* the master key, so handing it over reveals nothing about the key
 * that actually unwraps the vault.
 */
export async function deriveAuthHash(
  masterKey: Uint8Array,
  masterPassword: string,
): Promise<string> {
  const baseKey = await crypto.subtle.importKey('raw', masterKey as BufferSource, 'PBKDF2', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: utf8ToBytes(masterPassword) as BufferSource,
      iterations: 1,
      hash: 'SHA-256',
    },
    baseKey,
    256,
  )
  return bytesToBase64(new Uint8Array(bits))
}

/**
 * HKDF-SHA256 expansion. Used to split one secret into several independent keys —
 * the stretched master key, and the recovery key/verifier pair.
 *
 * Independence is the point: given the output for one `info` label, you learn nothing
 * about the output for another. That is what lets us hand the server a recovery
 * *verifier* while the recovery *key* stays on the user's paper kit.
 */
export async function hkdf(
  ikm: Uint8Array,
  info: string,
  length = 32,
  salt = new Uint8Array(0),
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, [
    'deriveBits',
  ])
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: salt as BufferSource,
      info: utf8ToBytes(info) as BufferSource,
    },
    key,
    length * 8,
  )
  return new Uint8Array(bits)
}

/** The key that wraps the vault key. Derived from the master key, never transmitted. */
export const deriveStretchedMasterKey = (masterKey: Uint8Array): Promise<Uint8Array> =>
  hkdf(masterKey, 'bitsaver-wrap-v1', 32)

/**
 * Whether this device can realistically run Argon2id at the default cost.
 *
 * `deviceMemory` is a coarse hint and absent on Safari/Firefox — when we can't tell,
 * we assume it's fine rather than silently downgrading everyone to PBKDF2.
 */
export function supportsArgon2Defaults(): boolean {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  if (typeof memory !== 'number') return true
  return memory >= 1
}
