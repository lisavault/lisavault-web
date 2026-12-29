import { create } from 'zustand'

import { folderApi, vaultApi } from '@/lib/api/endpoints'
import { decryptText, encryptText, peekItemSeal } from '@/lib/crypto'
import { decryptItem, encryptItem } from '@/lib/vault/item-format'
import { checkIntegrity } from '@/lib/vault/item-integrity'
import { loadSeenRevisions, saveSeenRevisions } from '@/lib/storage/item-revisions'
import { collectionsApi, type SharedCollection } from '@/lib/api/endpoints'
import { unwrapCollectionKey } from '@/lib/vault/collections'
import type {
  CipherData,
  CipherType,
  DecryptedCipher,
  DecryptedFolder,
  EncryptedCipher,
  EncryptedFolder,
} from '@/types/vault'
import { useSessionStore } from './session'

/**
 * The decrypted vault, in memory.
 *
 * Everything is decrypted once on unlock and kept here. That sounds heavy but isn't:
 * ten thousand items is a few megabytes of plain objects, and it makes search,
 * filtering and the health report instant with no round trips and no server ever
 * seeing a query.
 *
 * This store is wiped by session.lock(). It must never be persisted.
 */

export interface DecryptedCollection {
  id: string
  name: string
  keyVersion: number
  memberCount: number
  /** False when our wrapped copy would not open — usually a rotation we have not caught up with. */
  readable: boolean
  /** Teams (2026-12-28): a family collection or a team folder. */
  kind: 'family' | 'team'
  /** False = view-only for me. The server enforces it; the UI hides what would be refused. */
  canEdit: boolean
}

interface VaultState {
  ciphers: DecryptedCipher[]
  folders: DecryptedFolder[]
  collections: DecryptedCollection[]
  loading: boolean
  syncedAt: string | null
  error: string | null

  sync: (force?: boolean) => Promise<void>
  clear: () => void

  createCipher: (
    type: CipherType,
    data: CipherData,
    folderId?: string | null,
    collectionId?: string | null,
    clientRef?: string,
  ) => Promise<DecryptedCipher>
  updateCipher: (id: string, data: CipherData, patch?: { folderId?: string | null }) => Promise<void>
  /** Move between a personal vault and a shared collection. RE-ENCRYPTS — see below. */
  moveToCollection: (id: string, collectionId: string | null) => Promise<void>
  toggleFavorite: (id: string) => Promise<void>
  moveToFolder: (id: string, folderId: string | null) => Promise<void>
  deleteCipher: (id: string) => Promise<void>
  restoreCipher: (id: string) => Promise<void>
  purgeCipher: (id: string) => Promise<void>
  emptyTrash: () => Promise<number>

  createFolder: (name: string) => Promise<DecryptedFolder>
  renameFolder: (id: string, name: string) => Promise<void>
  deleteFolder: (id: string) => Promise<void>
}

const requireKey = (): CryptoKey => {
  const key = useSessionStore.getState().vaultKey
  if (!key) throw new Error('The vault is locked.')
  return key
}

/**
 * Collection keys, held for the life of the unlock.
 *
 * Module-scoped rather than in the store because they are CryptoKeys — the same reason
 * the vault key lives in the session store's memory and never in anything persisted.
 * Cleared by `clear()`, which session.lock() calls.
 */
let collectionKeys = new Map<string, CryptoKey>()

/**
 * Bumped by lock (`clear`) and by every change to the vault. A sync that started before a
 * bump throws its result away instead of writing it (audit 2026-12-28): otherwise a sync
 * still running when the vault locked put decrypted items back in memory behind the lock
 * screen, and a slow sync could overwrite an edit saved meanwhile with the older copy.
 */
let generation = 0
const bump = () => { generation += 1 }

/**
 * The key an item is encrypted under.
 *
 * ⚠️ THE SINGLE MOST IMPORTANT FUNCTION IN THIS FILE. An item with a `collectionId` is
 * encrypted under that collection's key, NOT the vault key — and because GCM is
 * authenticated, reaching for the wrong one fails as "could not decrypt" rather than
 * producing garbage. So a missing collection key is indistinguishable from corruption
 * unless we say which it was, which is what the thrown message is for.
 */
const keyForCollection = (collectionId: string | null | undefined): CryptoKey => {
  if (!collectionId) return requireKey()
  const key = collectionKeys.get(collectionId)
  if (!key) {
    throw new Error('This shared collection has been re-keyed. Sync again to get the new key.')
  }
  return key
}

/**
 * Unwrap every collection key we hold a copy of.
 *
 * A collection we cannot open is reported rather than dropped: it means somebody
 * rotated the key and our wrapped copy is stale, and showing the collection greyed out
 * with a reason beats it silently vanishing from the sidebar.
 */
async function loadCollectionKeys(
  collections: SharedCollection[],
  vaultKey: CryptoKey,
  startedAt: number,
): Promise<DecryptedCollection[]> {
  const keys = new Map<string, CryptoKey>()
  const decrypted: DecryptedCollection[] = []

  const myKeys = useSessionStore.getState().keys
  const protectedPrivateKey = myKeys?.protectedPrivateKey
  for (const collection of collections) {
    let key: CryptoKey | null = null
    if (collection.encryptedKey && protectedPrivateKey) {
      try {
        // eslint-disable-next-line no-await-in-loop
        key = await unwrapCollectionKey(collection.encryptedKey, myKeys!, vaultKey)
        keys.set(collection.id, key)
      } catch {
        key = null
      }
    }

    decrypted.push({
      id: collection.id,
      // The NAME is encrypted under the collection key too, so an unreadable key means
      // an unreadable name — hence the placeholder rather than a blank row.
      // eslint-disable-next-line no-await-in-loop
      name: key ? await decryptText(collection.name, key).catch(() => 'Could not decrypt') : 'Unavailable',
      keyVersion: collection.keyVersion,
      memberCount: collection.memberCount,
      readable: !!key,
      kind: collection.kind === 'team' ? 'team' : 'family',
      canEdit: collection.canEdit !== false,
    })
  }

  // Never hand keys back to a vault that locked (or changed) while they were being opened.
  if (startedAt === generation && useSessionStore.getState().vaultKey === vaultKey) collectionKeys = keys
  return decrypted
}

/**
 * Decrypt one item. A failure is recorded on the item rather than thrown: one corrupt
 * row must not blank out an entire vault, and the user needs to see that something is
 * wrong rather than silently lose an entry.
 */
async function decryptCipher(cipher: EncryptedCipher, key: CryptoKey): Promise<DecryptedCipher> {
  try {
    // v1 or v2. A v2 item must match the type and place on its row, or it fails here.
    const { data, seal } = await decryptItem(cipher.data, key, { type: cipher.type, collectionId: cipher.collectionId })
    return { ...cipher, data, seal }
  } catch (error) {
    return {
      ...cipher,
      data: { name: 'Could not decrypt', notes: '', fields: [] },
      decryptError: (error as Error).message,
    }
  }
}

/** The seal a just-written blob carries (null while v1 is still being written). */
const sealOf = (value: string) => peekItemSeal(value)

async function decryptFolder(folder: EncryptedFolder, key: CryptoKey): Promise<DecryptedFolder> {
  try {
    return { ...folder, name: await decryptText(folder.name, key) }
  } catch {
    return { ...folder, name: 'Could not decrypt' }
  }
}

export const useVaultStore = create<VaultState>((set, get) => ({
  ciphers: [],
  folders: [],
  collections: [],
  loading: false,
  syncedAt: null,
  error: null,

  /**
   * Pull the vault and decrypt it. Always a full sync for now — delta sync is wired on
   * the server (`?since=`) and worth switching on once anyone has a vault big enough to
   * notice, but a full sync is simpler and cannot drift.
   */
  sync: async (force = false) => {
    const key = requireKey()
    const startedAt = generation
    if (get().loading && !force) return

    set({ loading: true, error: null })
    try {
      // Collections FIRST: their keys are needed to decrypt shared items, and doing
      // them in parallel would race the key map against its own readers.
      // A failure here is not fatal — personal items must still open.
      const shared = await collectionsApi.list().catch(() => ({ collections: [] }))
      const collections = await loadCollectionKeys(shared.collections, key, startedAt)

      const response = await vaultApi.sync()
      const [ciphers, folders] = await Promise.all([
        Promise.all(
          response.ciphers.map((c) => {
            try {
              return decryptCipher(c, keyForCollection(c.collectionId))
            } catch (error) {
              // No key for that collection — report it on the item rather than failing
              // the whole sync, exactly as decryptCipher does for a corrupt row.
              return Promise.resolve({
                ...c,
                data: { name: 'Could not decrypt', notes: '', fields: [] },
                decryptError: (error as Error).message,
              } as DecryptedCipher)
            }
          }),
        ),
        Promise.all(response.folders.map((f) => decryptFolder(f, key))),
      ])

      // Copy / rollback check for v2 items, against what this browser has seen before.
      const userId = useSessionStore.getState().profile?.id
      const { issues, seen } = checkIntegrity(
        ciphers.map((c) => ({ rowId: c.id, seal: c.decryptError ? null : c.seal ?? null })),
        loadSeenRevisions(userId),
      )
      saveSeenRevisions(userId, seen)
      const checked = ciphers.map((c) => (issues[c.id] ? { ...c, integrity: issues[c.id] } : c))

      // Locked, or the vault changed, while this sync ran: drop the result (see `generation`).
      if (startedAt !== generation || useSessionStore.getState().vaultKey !== key) {
        set({ loading: false })
        return
      }
      set({ ciphers: checked, folders, collections, syncedAt: response.syncedAt, loading: false })

      // Housekeeping: drop trash that has aged out. Done here rather than in a server
      // cron so no background job ever touches vault rows.
      vaultApi.emptyTrash(true).catch(() => {})
    } catch (error) {
      set({ loading: false, error: (error as Error).message })
      throw error
    }
  },

  moveToCollection: async (id, collectionId) => {
    bump()
    const current = get().ciphers.find((c) => c.id === id)
    if (!current) return
    if ((current.collectionId ?? null) === collectionId) return

    /**
     * A move is a RE-ENCRYPT, not a field update: the item changes which key it lives
     * under. Decrypting is already done (the store holds plaintext), so this re-encrypts
     * under the destination key and sends both in one request — the server refuses a
     * move without new data for exactly this reason.
     */
    const encrypted = await encryptItem(current.data, keyForCollection(collectionId), {
      type: current.type, collectionId, previous: current.seal,
    })
    const { cipher } = await vaultApi.updateCipher(id, { data: encrypted, collectionId })

    set((state) => ({
      ciphers: state.ciphers.map((c) => (c.id === id ? { ...cipher, data: current.data, seal: sealOf(encrypted) } : c)),
    }))
  },

  clear: () => {
    bump()
    // Drop the collection keys with everything else. They are CryptoKeys for other
    // people's shared data; leaving them behind a lock screen would be the one place
    // this app kept a key past a lock.
    collectionKeys = new Map()
    set({ ciphers: [], folders: [], collections: [], syncedAt: null, error: null, loading: false })
  },

  createCipher: async (type, data, folderId = null, collectionId = null, clientRef) => {
    bump()
    // Encrypted under the COLLECTION's key when it is going into one — otherwise the
    // row would claim a collection while carrying bytes only its author could read.
    const encrypted = await encryptItem(data, keyForCollection(collectionId), { type, collectionId })
    const { cipher } = await vaultApi.createCipher({ type, data: encrypted, folderId, collectionId, clientRef })

    const decrypted: DecryptedCipher = { ...cipher, data, seal: sealOf(encrypted) }
    // A retried save gets the SAME item back — replace it rather than listing it twice.
    set((state) => ({ ciphers: [decrypted, ...state.ciphers.filter((c) => c.id !== cipher.id)] }))
    return decrypted
  },

  updateCipher: async (id, data, patch) => {
    bump()
    // Re-encrypt under whatever key this item already lives under. Reaching for the
    // vault key here would quietly make a shared item unreadable to everyone else.
    const current = get().ciphers.find((c) => c.id === id)
    if (!current) throw new Error('Item not found.')
    const encrypted = await encryptItem(data, keyForCollection(current.collectionId ?? null), {
      type: current.type, collectionId: current.collectionId, previous: current.seal,
    })
    const { cipher } = await vaultApi.updateCipher(id, { data: encrypted, ...patch })

    set((state) => ({
      ciphers: state.ciphers.map((c) => (c.id === id ? { ...cipher, data, seal: sealOf(encrypted) } : c)),
    }))
  },

  /**
   * Favourite and folder moves update optimistically — they are trivially reversible
   * and the UI should not stutter on a network round trip.
   */
  toggleFavorite: async (id) => {
    bump()
    const current = get().ciphers.find((c) => c.id === id)
    if (!current) return
    const favorite = !current.favorite

    set((state) => ({
      ciphers: state.ciphers.map((c) => (c.id === id ? { ...c, favorite } : c)),
    }))

    try {
      await vaultApi.updateCipher(id, { favorite })
    } catch (error) {
      set((state) => ({
        ciphers: state.ciphers.map((c) => (c.id === id ? { ...c, favorite: !favorite } : c)),
      }))
      throw error
    }
  },

  moveToFolder: async (id, folderId) => {
    bump()
    const previous = get().ciphers.find((c) => c.id === id)?.folderId ?? null
    set((state) => ({
      ciphers: state.ciphers.map((c) => (c.id === id ? { ...c, folderId } : c)),
    }))
    try {
      await vaultApi.updateCipher(id, { folderId })
    } catch (error) {
      set((state) => ({
        ciphers: state.ciphers.map((c) => (c.id === id ? { ...c, folderId: previous } : c)),
      }))
      throw error
    }
  },

  deleteCipher: async (id) => {
    bump()
    await vaultApi.deleteCipher(id)
    set((state) => ({
      ciphers: state.ciphers.map((c) =>
        c.id === id ? { ...c, deletedAt: new Date().toISOString() } : c,
      ),
    }))
  },

  restoreCipher: async (id) => {
    bump()
    await vaultApi.restoreCipher(id)
    set((state) => ({
      ciphers: state.ciphers.map((c) => (c.id === id ? { ...c, deletedAt: null } : c)),
    }))
  },

  purgeCipher: async (id) => {
    bump()
    await vaultApi.purgeCipher(id)
    set((state) => ({ ciphers: state.ciphers.filter((c) => c.id !== id) }))
  },

  emptyTrash: async () => {
    bump()
    const { purged } = await vaultApi.emptyTrash(false)
    // The server empties PERSONAL trash only; shared trashed items stay (and would reappear).
    set((state) => ({ ciphers: state.ciphers.filter((c) => !(c.deletedAt && !c.collectionId)) }))
    return purged
  },

  createFolder: async (name) => {
    bump()
    const key = requireKey()
    const { folder } = await folderApi.create(await encryptText(name, key))
    const decrypted: DecryptedFolder = { ...folder, name }
    set((state) => ({ folders: [...state.folders, decrypted] }))
    return decrypted
  },

  renameFolder: async (id, name) => {
    bump()
    const key = requireKey()
    const { folder } = await folderApi.update(id, await encryptText(name, key))
    set((state) => ({
      folders: state.folders.map((f) => (f.id === id ? { ...folder, name } : f)),
    }))
  },

  /** Items in the folder are unfiled, not deleted — the server does the same. */
  deleteFolder: async (id) => {
    bump()
    await folderApi.remove(id)
    set((state) => ({
      folders: state.folders.filter((f) => f.id !== id),
      ciphers: state.ciphers.map((c) => (c.folderId === id ? { ...c, folderId: null } : c)),
    }))
  },
}))

// ── selectors ───────────────────────────────────────────────────

export const activeCiphers = (state: VaultState): DecryptedCipher[] =>
  state.ciphers.filter((c) => !c.deletedAt)

export const trashedCiphers = (state: VaultState): DecryptedCipher[] =>
  state.ciphers.filter((c) => c.deletedAt)
