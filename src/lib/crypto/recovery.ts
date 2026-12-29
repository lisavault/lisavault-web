import { base32ToBytes, bytesToBase32, bytesToBase64, randomBytes, wipe } from './encoding'
import { importAesKey } from './encstring'
import { hkdf } from './kdf'

/**
 * The Recovery Kit.
 *
 * The answer to "forget your master password, lose everything". A single high-entropy
 * secret, shown once at signup and meant to be printed or written down, that
 * independently unwraps the vault key.
 *
 * It is emphatically NOT an escrow: the code never reaches our servers, so recovery is
 * something the user can do and we cannot. Lose both the master password and the kit,
 * and the vault is gone — for us as much as for anyone.
 *
 * ── how one secret safely becomes two values ────────────────────
 *
 *   recoverySecret (160 random bits, printed on the kit)
 *        ├── HKDF(info="bitsaver-recovery-key-v1")  → recoveryKey      (stays on device)
 *        └── HKDF(info="bitsaver-recovery-auth-v1") → recoveryVerifier (sent to server)
 *
 * HKDF outputs under different `info` labels are independent, so the verifier we hand
 * the server tells it nothing about the key that opens the vault. The server bcrypts
 * the verifier and uses it only to decide whether to release the recovery-wrapped
 * blob — which is itself still ciphertext to it.
 *
 * 160 bits is far past brute force, so publishing a hash of it (which is what the
 * verifier amounts to) is safe in a way that hashing a human-chosen password is not.
 */

const SECRET_BYTES = 20 // 160 bits
const PREFIX = 'BS1'

/**
 * Format: BS1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
 *
 * Crockford base32 (see encoding.ts): no I, L, O or U, so nothing on the printed page
 * can be confused with 1 or 0. Grouped in eights because people transcribe chunks, not
 * strings. The BS1 prefix versions the format and makes the code recognisable if
 * someone finds it loose in a drawer.
 */
export function generateRecoveryCode(): string {
  const secret = randomBytes(SECRET_BYTES)
  const encoded = bytesToBase32(secret) // 32 characters
  wipe(secret)

  const groups = encoded.match(/.{1,8}/g) ?? []
  return `${PREFIX}-${groups.join('-')}`
}

/** Strip formatting so "bs1 abcd efgh…" and "BS1-ABCD-EFGH-…" are the same code. */
export function normalizeRecoveryCode(code: string): string {
  const cleaned = code.trim().toUpperCase().replace(/[\s-]/g, '')
  return cleaned.startsWith(PREFIX) ? cleaned.slice(PREFIX.length) : cleaned
}

export function isValidRecoveryCodeFormat(code: string): boolean {
  const body = normalizeRecoveryCode(code)
  if (body.length !== 32) return false
  try {
    base32ToBytes(body)
    return true
  } catch {
    return false
  }
}

/**
 * Turn a recovery code into the two derived values.
 *
 * `recoveryKey` is a non-extractable AES-GCM key that unwraps the vault key.
 * `recoveryVerifier` is base64 and is the only half that ever leaves the device.
 */
export async function deriveRecoveryMaterial(code: string): Promise<{
  recoveryKey: CryptoKey
  recoveryVerifier: string
}> {
  if (!isValidRecoveryCodeFormat(code)) {
    throw new Error("That doesn't look like a valid Recovery Kit code.")
  }

  const secret = base32ToBytes(normalizeRecoveryCode(code))

  const keyBytes = await hkdf(secret, 'bitsaver-recovery-key-v1', 32)
  const verifierBytes = await hkdf(secret, 'bitsaver-recovery-auth-v1', 32)
  wipe(secret)

  const recoveryKey = await importAesKey(keyBytes)
  wipe(keyBytes)

  return { recoveryKey, recoveryVerifier: bytesToBase64(verifierBytes) }
}
