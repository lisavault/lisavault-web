import { ml_kem768_x25519 as xwing } from '@noble/post-quantum/hybrid.js'

import { base64ToBytes, bytesToBase64, randomBytes, wipe } from './encoding'
import { decryptBytes, encryptBytes, importAesKey, type EncString } from './encstring'
import { hkdf } from './kdf'

/**
 * Post-quantum key wrapping: handing a 256-bit key to another person so that a future
 * quantum computer cannot open it.
 *
 * Why this exists: shared folders and emergency access hand a symmetric key to someone
 * else. Wrapping it to their RSA key is safe today, but RSA falls to a large quantum
 * computer, and a wrapped key copied now could be opened then ("harvest now, decrypt
 * later"). The vault itself does not need this — it is AES-256-GCM under keys derived with
 * Argon2id, which a quantum computer does not break.
 *
 * Scheme: X-Wing (draft-connolly-cfrg-xwing-kem), a hybrid of ML-KEM-768 (FIPS 203) and
 * X25519. An attacker must break BOTH to recover the key, so this is never weaker than the
 * classical part alone.
 *
 *   (ct, ss) = X-Wing.Encapsulate(recipient's public key)
 *   kek      = HKDF-SHA256(ss, info = "lisavault-pq-wrap-v1\n" + purpose)
 *   wrapped  = "pq1." + base64(ct) + "." + base64(iv) + "." + base64(AES-256-GCM(kek, key))
 *
 * `purpose` ("collection" or "emergency") binds a wrap to what it is for: a wrap made for
 * one cannot be presented as the other. Each wrap uses a fresh encapsulation, so every KEK
 * is used exactly once.
 *
 * Key pair: the private key is a 32-byte X-Wing seed, stored encrypted under the owner's
 * vault key exactly like the RSA private key. Public key 1216 bytes, ciphertext 1120.
 */

export const PQ_WRAP_PREFIX = 'pq1'
const LABEL = 'lisavault-pq-wrap-v1'
const KEY_BYTES = 32

export type WrapPurpose = 'collection' | 'emergency'

/**
 * Whether NEW wraps use the post-quantum scheme when the recipient has a post-quantum key.
 * Reading is always on. Writing stays off until every client that opens shared items can
 * read pq1 wraps — otherwise a member on an older client would lose access.
 */
export const WRITE_PQ_WRAP = false

export const isPqWrap = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith(`${PQ_WRAP_PREFIX}.`)

const kekFor = async (sharedSecret: Uint8Array, purpose: WrapPurpose) =>
  importAesKey(await hkdf(sharedSecret, `${LABEL}\n${purpose}`, 32))

/** A new key pair. The seed is encrypted under the vault key before it leaves this function. */
export async function generatePqKeyPair(vaultKey: CryptoKey): Promise<{ pqPublicKey: string; protectedPqPrivateKey: EncString }> {
  const seed = randomBytes(32)
  try {
    const { publicKey } = xwing.keygen(seed)
    return { pqPublicKey: bytesToBase64(publicKey), protectedPqPrivateKey: await encryptBytes(seed, vaultKey) }
  } finally {
    wipe(seed)
  }
}

export async function wrapKeyToPq(rawKey: Uint8Array, pqPublicKey: string, purpose: WrapPurpose): Promise<string> {
  if (rawKey.length !== KEY_BYTES) throw new Error(`Key must be ${KEY_BYTES} bytes`)
  const publicKey = base64ToBytes(pqPublicKey)
  if (publicKey.length !== xwing.lengths.publicKey) throw new Error('Not a post-quantum public key')
  const { cipherText, sharedSecret } = xwing.encapsulate(publicKey)
  try {
    const sealed = await encryptBytes(rawKey, await kekFor(sharedSecret, purpose))
    const [, iv, body] = sealed.split('.')
    return `${PQ_WRAP_PREFIX}.${bytesToBase64(cipherText)}.${iv}.${body}`
  } finally {
    wipe(sharedSecret)
  }
}

/** Open a pq1 wrap with my own private key (itself encrypted under my vault key). Caller wipes the result. */
export async function unwrapPqKeyBytes(
  wrapped: string,
  myProtectedPqPrivateKey: EncString,
  myVaultKey: CryptoKey,
  purpose: WrapPurpose,
): Promise<Uint8Array> {
  const parts = wrapped.split('.')
  if (parts.length !== 4 || parts[0] !== PQ_WRAP_PREFIX) throw new Error('Unrecognised wrapped key')
  const seed = await decryptBytes(myProtectedPqPrivateKey, myVaultKey)
  let sharedSecret: Uint8Array | null = null
  try {
    const { secretKey } = xwing.keygen(seed)
    sharedSecret = xwing.decapsulate(base64ToBytes(parts[1]), secretKey)
    wipe(secretKey)
    const raw = await decryptBytes(`v1.${parts[2]}.${parts[3]}`, await kekFor(sharedSecret, purpose))
    if (raw.length !== KEY_BYTES) throw new Error('Wrong key length')
    return raw
  } finally {
    wipe(seed)
    if (sharedSecret) wipe(sharedSecret)
  }
}
