import { wrapKeyTo, unwrapKeyWith, type MyPrivateKeys, type Recipient } from '@/lib/crypto/rsa-wrap'
import type { EncString } from '@/lib/crypto/encstring'

/**
 * Emergency access key-wrapping.
 *
 * The actual RSA work lives in `lib/crypto/rsa-wrap` and is shared with shared
 * collections — it is the same operation (hand a 32-byte symmetric key to somebody
 * else's public key), and two copies would be two places to get it subtly different.
 * What is emergency-access-specific is only the naming and the error wording.
 *
 * ⚠️ The grantor's vault key must be EXPORTABLE for this to work. It is imported
 * non-extractable everywhere else on purpose, so `confirm` re-derives it rather than
 * reaching for the session's copy — see the note on wrapVaultKeyFor.
 */

/**
 * Wrap the grantor's vault key to a contact's public key.
 *
 * Takes the RAW key bytes rather than a CryptoKey: the session holds the vault key as a
 * NON-extractable CryptoKey (deliberately — it means a stray bug cannot serialise it
 * out), so it cannot be exported here. The caller re-derives the raw bytes from the
 * master password at confirm time, which also has the useful property that giving
 * somebody emergency access requires proving you are still you.
 */
export async function wrapVaultKeyFor(
  rawVaultKey: Uint8Array,
  grantee: string | Recipient,
): Promise<string> {
  if (rawVaultKey.length !== 32) throw new Error('Vault key must be 32 bytes')
  return wrapKeyTo(rawVaultKey, grantee, 'emergency')
}

/**
 * Unwrap a grantor's vault key with the grantee's own private key.
 *
 * Returns an AES key usable for decryption. The grantee's private key is itself wrapped
 * under their vault key, so this only works for someone who has unlocked their own
 * vault — which is the property that makes the stored blob useless to the server and to
 * anyone who steals the database.
 */
export async function unwrapVaultKey(
  encryptedVaultKey: string,
  mine: EncString | MyPrivateKeys,
  myVaultKey: CryptoKey,
): Promise<CryptoKey> {
  try {
    return await unwrapKeyWith(encryptedVaultKey, mine, myVaultKey, 'vault key', 'emergency')
  } catch {
    // A failure here means the blob was wrapped to a different key — the grantor
    // re-keyed, or the record is stale. NOT "wrong password".
    throw new Error('This vault key could not be unwrapped. Ask them to set you up again.')
  }
}

/** "in 3 days" · "today" — how long is left on a pending request. */
export function describeWait(availableAt: string | null): string {
  if (!availableAt) return ''
  const ms = new Date(availableAt).getTime() - Date.now()
  if (ms <= 0) return 'available now'
  const days = Math.ceil(ms / (24 * 60 * 60 * 1000))
  if (days === 1) return 'available tomorrow'
  return `available in ${days} days`
}
