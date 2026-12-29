import { randomBytes, wipe } from '@/lib/crypto/encoding'
import { importAesKey, type EncString } from '@/lib/crypto/encstring'
import { unwrapKeyBytesWith, unwrapKeyWith, wrapKeyTo, type MyPrivateKeys, type Recipient } from '@/lib/crypto/rsa-wrap'

/**
 * Shared-collection keys.
 *
 * A collection has ONE random 256-bit key. Every item in it — and the collection's own
 * name — is encrypted under that key, and the key is stored wrapped separately to each
 * member's RSA public key.
 *
 * Consequences worth holding in mind when touching anything downstream:
 *
 *   · An item's `collectionId` decides which key decrypts it. There is no way to work
 *     it out from the ciphertext, and using the wrong key fails as an authentication
 *     error (GCM), not as garbage — so a missing key looks like corruption unless the
 *     caller checks.
 *   · Moving an item between a personal vault and a collection is a RE-ENCRYPT, not a
 *     field update.
 *   · Rotating (after somebody leaves) means re-encrypting every item in the collection
 *     under a fresh key. That is practical here — collections are small — and it is the
 *     only thing that actually revokes what a departed member already knows.
 */

/**
 * A fresh collection key, returned as raw bytes AND as a usable CryptoKey.
 *
 * The caller needs both: the bytes to wrap to each member, the key to encrypt with.
 * ⚠️ Caller owns the bytes and must `wipe()` them once every member has been wrapped.
 */
export async function createCollectionKey(): Promise<{ raw: Uint8Array; key: CryptoKey }> {
  const raw = randomBytes(32)
  return { raw, key: await importAesKey(raw) }
}

/**
 * Wrap a collection key to one member. Pass the member (RSA + post-quantum public keys): the
 * wrap is post-quantum when that is switched on and they have the key, RSA otherwise.
 */
export const wrapCollectionKeyFor = (raw: Uint8Array, member: string | Recipient): Promise<string> =>
  wrapKeyTo(raw, member, 'collection')

/** Open my own wrapped copy. Needs my unlocked vault, which unwraps my private key. */
export const unwrapCollectionKey = (
  encryptedKey: string,
  mine: EncString | MyPrivateKeys,
  myVaultKey: CryptoKey,
): Promise<CryptoKey> =>
  unwrapKeyWith(encryptedKey, mine, myVaultKey, 'collection key', 'collection')

/**
 * Re-wrap MY copy of a collection key to somebody else.
 *
 * Used when confirming a new member: I hold a wrapped copy, they need their own. The
 * raw bytes exist only inside this function and are wiped before it returns.
 */
export async function reWrapCollectionKey(
  myEncryptedKey: string,
  mine: EncString | MyPrivateKeys,
  myVaultKey: CryptoKey,
  recipient: string | Recipient,
): Promise<string> {
  const raw = await unwrapKeyBytesWith(
    myEncryptedKey, mine, myVaultKey, 'collection key', 'collection',
  )
  try {
    return await wrapKeyTo(raw, recipient, 'collection')
  } finally {
    wipe(raw)
  }
}

/**
 * Wrap one key to several members at once, skipping anyone without a public key.
 *
 * Returns the recipients it could NOT wrap for, rather than throwing: a member who
 * signed up before keypairs existed, or whose record is odd, should not block the other
 * five from getting access. The caller surfaces the skipped list.
 */
export async function wrapForMembers(
  raw: Uint8Array,
  members: { userId: string | null; publicKey?: string | null; pqPublicKey?: string | null }[],
): Promise<{ keys: { userId: string; encryptedKey: string }[]; skipped: string[] }> {
  const keys: { userId: string; encryptedKey: string }[] = []
  const skipped: string[] = []

  for (const member of members) {
    if (!member.userId || !member.publicKey) {
      if (member.userId) skipped.push(member.userId)
      continue
    }
    // Sequential rather than Promise.all: RSA-OAEP over six members is microseconds,
    // and a serial loop keeps the failure attributable to one member.
    // eslint-disable-next-line no-await-in-loop
    keys.push({ userId: member.userId, encryptedKey: await wrapKeyTo(raw, member, 'collection') })
  }

  return { keys, skipped }
}

/** Convenience for the rotate flow: make a key, wrap it, and hand back both halves. */
export async function rotateKeyFor(
  members: { userId: string | null; publicKey?: string | null; pqPublicKey?: string | null }[],
): Promise<{ key: CryptoKey; keys: { userId: string; encryptedKey: string }[]; skipped: string[] }> {
  const { raw, key } = await createCollectionKey()
  try {
    const { keys, skipped } = await wrapForMembers(raw, members)
    if (keys.length === 0) {
      throw new Error('Could not wrap the new key for anybody — nothing was changed.')
    }
    return { key, keys, skipped }
  } finally {
    // The only copy of the raw key in this tab, gone whether or not wrapping succeeded.
    wipe(raw)
  }
}
