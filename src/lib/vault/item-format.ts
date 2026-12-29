import {
  newItemId,
  openItem,
  PERSONAL_PLACE,
  sealItem,
  encryptJson,
  type EncString,
  type ItemSeal,
} from '@/lib/crypto'
import type { CipherData } from '@/types/vault'

/**
 * The ONE place an item's data is encrypted or decrypted (item format v2, 2026-12-28).
 *
 * 🔴 WRITING v2 IS OFF. Every client must be able to READ v2 before anyone writes it —
 * an app that cannot read v2 would show those items as "could not decrypt". Order:
 *   1. readers: web + extension (this release), Android, iOS — all shipped and in use
 *   2. then flip WRITE_ITEM_V2 here AND the same switch on every other platform
 * Until then this writes v1 exactly as before, and reads both.
 */
export const WRITE_ITEM_V2 = false

/** Where an item lives, as bound into its seal: 'personal' or the shared folder's id. */
export const placeOf = (collectionId: string | null | undefined): string => collectionId || PERSONAL_PLACE

export interface ItemContext {
  type: number
  collectionId: string | null | undefined
  /** The item's current seal when it is being CHANGED (keeps its id, raises the revision). */
  previous?: ItemSeal | null
}

/** The seal the next write will carry: same id for the item's whole life, revision + 1. */
export const nextSeal = (previous: ItemSeal | null | undefined): ItemSeal => ({
  id: previous?.id ?? newItemId(),
  revision: (previous?.revision ?? 0) + 1,
})

export async function encryptItem(
  data: CipherData,
  key: CryptoKey,
  context: ItemContext,
  { writeV2 = WRITE_ITEM_V2 }: { writeV2?: boolean } = {},
): Promise<EncString> {
  if (!writeV2) return encryptJson(data, key)
  return sealItem(JSON.stringify(data), key, { type: context.type, place: placeOf(context.collectionId) }, nextSeal(context.previous))
}

export async function decryptItem(
  value: EncString,
  key: CryptoKey,
  context: { type: number; collectionId: string | null | undefined },
): Promise<{ data: CipherData; seal: ItemSeal | null }> {
  const opened = await openItem(value, key, { type: context.type, place: placeOf(context.collectionId) })
  return { data: JSON.parse(opened.plaintext) as CipherData, seal: opened.seal }
}
