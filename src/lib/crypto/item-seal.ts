import { base64ToBytes, bytesToBase64, bytesToUtf8, randomBytes, utf8ToBytes } from './encoding'
import type { EncString } from './encstring'
import { decryptText } from './encstring'

/**
 * Item sealing — the v2 format for vault items.
 *
 *   v2.<item-id>.<revision>.<iv-base64>.<ciphertext-base64>
 *
 * Same AES-256-GCM as v1, plus ASSOCIATED DATA that binds each item's ciphertext to:
 *
 *   item-id   128 random bits, made by the client when the item is created, base64url
 *   revision  a counter the client raises on every change (1, 2, 3 …)
 *   type      the item type (login, card, note, identity …)
 *   place     where the item lives: 'personal', or the id of the shared folder
 *
 * Why: v1 proves a blob was not altered, but not WHERE it belongs. A server that cannot
 * read anything could still show one item's ciphertext under another item, move a blob
 * between a personal vault and a shared folder, or serve an older version of an item.
 * With v2:
 *
 *   · a blob shown with a different type or place fails to decrypt (GCM tag over the AAD);
 *   · the item-id and revision travel inside the authenticated blob, so a client can see
 *     two rows claiming the same item-id (a copy) or a revision lower than one it has
 *     already seen (a rollback) — see lib/vault/item-integrity.ts.
 *
 * Not covered by the format alone: an item silently REMOVED or withheld. That needs a
 * signed list of every item, which is a separate design.
 *
 * The associated data is the UTF-8 encoding of these five lines, joined by '\n':
 *
 *   lisavault-item-v2
 *   <item-id>
 *   <revision, decimal>
 *   <type, decimal>
 *   <place>
 *
 * 🔴 The label, the field order and the separator are PROTOCOL CONSTANTS shared by every
 * client. Changing any of them makes every v2 item unreadable on every platform.
 */

export const ITEM_SEAL_LABEL = 'lisavault-item-v2'
export const PERSONAL_PLACE = 'personal'

const IV_BYTES = 12
const ID_BYTES = 16
const MAX_REVISION = 2 ** 31 - 1
const ID_RE = /^[A-Za-z0-9_-]{22}$/
const PLACE_RE = /^[A-Za-z0-9_-]{1,64}$/

/** What the item is and where it lives — supplied by the caller from the row, never from the blob. */
export interface ItemBinding {
  type: number
  /** 'personal', or the shared folder's id. */
  place: string
}

/** The item's identity, carried inside the blob. */
export interface ItemSeal {
  id: string
  revision: number
}

export interface OpenedItem {
  plaintext: string
  /** null for a v1 blob, which carries no identity. */
  seal: ItemSeal | null
}

const toBase64Url = (bytes: Uint8Array) =>
  bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** A fresh item-id. Made once, when an item is created, and kept for its whole life. */
export const newItemId = (): string => toBase64Url(randomBytes(ID_BYTES))

const checkBinding = (binding: ItemBinding) => {
  if (!Number.isInteger(binding.type) || binding.type < 0 || binding.type > 255) {
    throw new Error('Invalid item type for sealing')
  }
  if (!PLACE_RE.test(binding.place)) throw new Error('Invalid item place for sealing')
}

const checkSeal = (seal: ItemSeal) => {
  if (!ID_RE.test(seal.id)) throw new Error('Invalid item id for sealing')
  if (!Number.isInteger(seal.revision) || seal.revision < 1 || seal.revision > MAX_REVISION) {
    throw new Error('Invalid item revision for sealing')
  }
}

export const itemAssociatedData = (seal: ItemSeal, binding: ItemBinding): Uint8Array =>
  utf8ToBytes([ITEM_SEAL_LABEL, seal.id, String(seal.revision), String(binding.type), binding.place].join('\n'))

/** Seal an item's plaintext (normally JSON) as v2. */
export async function sealItem(
  plaintext: string,
  key: CryptoKey,
  binding: ItemBinding,
  seal: ItemSeal,
): Promise<EncString> {
  checkBinding(binding)
  checkSeal(seal)
  const iv = randomBytes(IV_BYTES)
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource, additionalData: itemAssociatedData(seal, binding) as BufferSource },
      key,
      utf8ToBytes(plaintext) as BufferSource,
    ),
  )
  return `v2.${seal.id}.${seal.revision}.${bytesToBase64(iv)}.${bytesToBase64(ciphertext)}`
}

/**
 * Open an item blob of EITHER version. v1 is read as before (no binding to check);
 * v2 must match the binding the caller supplies, or it fails exactly like a wrong key.
 */
export async function openItem(value: EncString, key: CryptoKey, binding: ItemBinding): Promise<OpenedItem> {
  if (value.startsWith('v1.')) return { plaintext: await decryptText(value, key), seal: null }

  const parts = value.split('.')
  if (parts.length !== 5 || parts[0] !== 'v2') throw new Error('Unrecognised encrypted value')
  const seal: ItemSeal = { id: parts[1], revision: Number(parts[2]) }
  if (!/^\d{1,10}$/.test(parts[2])) throw new Error('Unrecognised encrypted value')
  checkSeal(seal)
  checkBinding(binding)

  try {
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(parts[3]) as BufferSource,
        additionalData: itemAssociatedData(seal, binding) as BufferSource,
      },
      key,
      base64ToBytes(parts[4]) as BufferSource,
    )
    return { plaintext: bytesToUtf8(new Uint8Array(plain)), seal }
  } catch {
    // Wrong key, altered bytes, or shown with the wrong type / place / id / revision.
    // All mean "this item cannot be trusted here"; saying which would be a small oracle.
    throw new Error('Could not decrypt — wrong key, corrupted data, or the item is not where it belongs')
  }
}

/** The identity inside a blob, read WITHOUT decrypting (null for v1). Untrusted until opened. */
export const peekItemSeal = (value: EncString): ItemSeal | null => {
  const parts = value.split('.')
  if (parts[0] !== 'v2' || parts.length !== 5 || !/^\d{1,10}$/.test(parts[2])) return null
  return { id: parts[1], revision: Number(parts[2]) }
}
