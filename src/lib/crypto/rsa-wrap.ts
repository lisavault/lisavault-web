import { base64ToBytes, bytesToBase64, wipe } from './encoding'
import { importAesKey, type EncString } from './encstring'
import { importPublicKey, unwrapPrivateKey } from './keys'
import { isPqWrap, unwrapPqKeyBytes, wrapKeyToPq, WRITE_PQ_WRAP, type WrapPurpose } from './pq-wrap'

/**
 * Wrapping a symmetric key to somebody else's public key.
 *
 * Used by BOTH features that hand a key to another person — emergency access (the vault
 * key) and shared collections (a collection key). It is the same operation, so it lives
 * here once: two copies of a key-wrapping routine is two places to get padding, key
 * import, or error handling subtly different.
 *
 * Two schemes, told apart by the wrapped value itself:
 *   RSA-OAEP-2048 / SHA-256   base64 — every account has this key pair
 *   post-quantum "pq1"        X-Wing (ML-KEM-768 + X25519), see pq-wrap.ts — accounts
 *                             gain this key pair as their clients update
 * Unwrapping accepts both. Wrapping uses pq1 when `WRITE_PQ_WRAP` is on and the recipient
 * has a post-quantum key, and RSA otherwise, so nobody is ever left without a wrap.
 */

/** The 256-bit keys this module wraps. Anything else is a bug in the caller. */
const KEY_BYTES = 32

export type { WrapPurpose } from './pq-wrap'

/** Someone a key can be wrapped to. A bare string is an RSA public key (older callers). */
export interface Recipient {
  publicKey?: string | null
  pqPublicKey?: string | null
}

/** My own private keys, each encrypted under my vault key. A bare string is the RSA one. */
export interface MyPrivateKeys {
  protectedPrivateKey: EncString | null
  protectedPqPrivateKey?: EncString | null
}

const asRecipient = (r: string | Recipient): Recipient => (typeof r === 'string' ? { publicKey: r } : r)
const asMine = (m: EncString | MyPrivateKeys): MyPrivateKeys => (typeof m === 'string' ? { protectedPrivateKey: m } : m)
const purposeOf = (label: string): WrapPurpose => (label === 'vault key' ? 'emergency' : 'collection')

export async function wrapKeyTo(
  rawKey: Uint8Array,
  recipient: string | Recipient,
  purpose: WrapPurpose = 'collection',
  { pq = WRITE_PQ_WRAP }: { pq?: boolean } = {},
): Promise<string> {
  if (rawKey.length !== KEY_BYTES) throw new Error(`Key must be ${KEY_BYTES} bytes`)
  const { publicKey: rsa, pqPublicKey } = asRecipient(recipient)

  if (pq && pqPublicKey) return wrapKeyToPq(rawKey, pqPublicKey, purpose)
  if (!rsa) throw new Error('This person has no encryption key yet.')

  const publicKey = await importPublicKey(rsa)
  const wrapped = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, rawKey as BufferSource),
  )
  return bytesToBase64(wrapped)
}

/**
 * Unwrap with my own private key, which is itself wrapped under my vault key.
 *
 * That double wrapping is what makes the stored blob useless to the server: opening it
 * needs a master password we have never received.
 *
 * `label` only shapes the error message — a failure here means the blob was wrapped to
 * a different key (the sender re-keyed, or the record is stale), and saying which kind
 * of thing failed saves a support round trip.
 */
export async function unwrapKeyWith(
  wrappedKey: string,
  mine: EncString | MyPrivateKeys,
  myVaultKey: CryptoKey,
  label = 'key',
  purpose: WrapPurpose = purposeOf(label),
): Promise<CryptoKey> {
  const raw = await unwrapKeyBytesWith(wrappedKey, mine, myVaultKey, label, purpose)
  const key = await importAesKey(raw)
  wipe(raw)
  return key
}

/**
 * The same unwrap, but handing back the RAW bytes.
 *
 * Needed because keys imported by `unwrapKeyWith` are **non-extractable** — deliberately,
 * so a stray bug cannot serialise one out — and re-wrapping a collection key to a new
 * member requires the bytes. Rather than weakening that, the two flows that genuinely
 * need bytes (confirming a member, rotating a key) re-unwrap from their own stored blob.
 *
 * ⚠️ The caller owns the returned bytes and MUST `wipe()` them, in a `finally`.
 */
export async function unwrapKeyBytesWith(
  wrappedKey: string,
  mine: EncString | MyPrivateKeys,
  myVaultKey: CryptoKey,
  label = 'key',
  purpose: WrapPurpose = purposeOf(label),
): Promise<Uint8Array> {
  const keys = asMine(mine)

  if (isPqWrap(wrappedKey)) {
    if (!keys.protectedPqPrivateKey) {
      throw new Error(`This ${label} needs this account's post-quantum key, which this device does not have yet. Sign in again to get it.`)
    }
    try {
      return await unwrapPqKeyBytes(wrappedKey, keys.protectedPqPrivateKey, myVaultKey, purpose)
    } catch {
      throw new Error(`This ${label} could not be unwrapped. It may have been replaced.`)
    }
  }

  if (!keys.protectedPrivateKey) throw new Error(`This ${label} could not be unwrapped: this account has no RSA key.`)
  const privateKey = await unwrapPrivateKey(keys.protectedPrivateKey, myVaultKey)
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'RSA-OAEP' },
        privateKey,
        base64ToBytes(wrappedKey) as BufferSource,
      ),
    )
  } catch {
    throw new Error(`This ${label} could not be unwrapped. It may have been replaced.`)
  }
}
