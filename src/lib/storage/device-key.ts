/**
 * "Stay unlocked on this device".
 *
 * IndexedDB can store a CryptoKey object directly. When that key was imported as
 * NON-EXTRACTABLE, the browser persists the key material somewhere script cannot reach:
 * code can retrieve the handle and use it to decrypt, but `exportKey` refuses and there
 * are no raw bytes to read out of storage. That is meaningfully better than stashing a
 * key as base64 in localStorage, which is simply readable.
 *
 * ── the honest tradeoff ─────────────────────────────────────────
 * This still means someone with access to the unlocked browser profile can open the
 * vault without knowing the master password — for as long as the idle timer would have
 * kept an open tab unlocked anyway, sliding with activity, and never on a device marked
 * "shared or public" at login/unlock. Since 2026-11-13 it is ON by default
 * (decided: a refresh locking the vault read as a broken session); before that it was an
 * opt-in one-hour checkbox on the unlock screen only.
 */

const DB_NAME = 'bitsaver'
const DB_VERSION = 1
const STORE = 'device-keys'
const RECORD_ID = 'vault-key'

export interface StoredDeviceKey {
  id: string
  key: CryptoKey
  email: string
  expiresAt: number
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest,
): Promise<T | null> {
  try {
    const db = await openDb()
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = run(tx.objectStore(STORE))
      request.onsuccess = () => resolve((request.result as T) ?? null)
      request.onerror = () => reject(request.error)
      tx.oncomplete = () => db.close()
    })
  } catch {
    // Private browsing, blocked storage, quota — the feature degrades to "off".
    return null
  }
}

/** Remember the vault key on this device for `ttlMinutes`. */
export async function rememberVaultKey(
  key: CryptoKey,
  email: string,
  ttlMinutes: number,
): Promise<void> {
  const record: StoredDeviceKey = {
    id: RECORD_ID,
    key,
    email,
    expiresAt: Date.now() + ttlMinutes * 60 * 1000,
  }
  await withStore('readwrite', (store) => store.put(record))
}

/**
 * Retrieve a remembered key. Returns null when absent, expired, or belonging to a
 * different account — and clears it in those last two cases.
 */
export async function recallVaultKey(email: string): Promise<CryptoKey | null> {
  const record = await withStore<StoredDeviceKey>('readonly', (store) => store.get(RECORD_ID))
  if (!record) return null

  if (record.expiresAt < Date.now() || record.email !== email) {
    await forgetVaultKey()
    return null
  }
  return record.key
}

/**
 * Slide the expiry forward on activity — the remembered key lives exactly as long as the
 * idle timer would keep the tab unlocked. A no-op when nothing is remembered (or it has
 * already expired: an expired key is never revived).
 */
export async function touchVaultKey(ttlMinutes: number): Promise<void> {
  const record = await withStore<StoredDeviceKey>('readonly', (store) => store.get(RECORD_ID))
  if (!record || record.expiresAt < Date.now()) return
  await withStore('readwrite', (store) => store.put({ ...record, expiresAt: Date.now() + ttlMinutes * 60 * 1000 }))
}

// ── "this is a shared computer" — remembered per browser, never synced ────────────
const SHARED_KEY = 'lisavault.sharedDevice'
export const isSharedDevice = (): boolean => {
  try {
    return localStorage.getItem(SHARED_KEY) === '1'
  } catch {
    return false
  }
}
export const setSharedDevice = (shared: boolean): void => {
  try {
    if (shared) localStorage.setItem(SHARED_KEY, '1')
    else localStorage.removeItem(SHARED_KEY)
  } catch {
    /* private mode — nothing is remembered there anyway */
  }
}

/**
 * How long a refresh keeps the vault unlocked: the user's own "Lock when idle" time
 * (decided 2026-11-13 — refresh used to lock every time, which read as a broken
 * session). "Never" (0) is capped at 12 hours; a shared computer gets 0 = always lock.
 */
export const MAX_REMEMBER_MINUTES = 12 * 60
export function rememberMinutesFor(autoLockMinutes: number | undefined, shared: boolean): number {
  if (shared) return 0
  const idle = autoLockMinutes ?? 30
  return idle > 0 ? Math.min(idle, MAX_REMEMBER_MINUTES) : MAX_REMEMBER_MINUTES
}

export async function forgetVaultKey(): Promise<void> {
  await withStore('readwrite', (store) => store.delete(RECORD_ID))
}

export async function hasRememberedKey(): Promise<boolean> {
  const record = await withStore<StoredDeviceKey>('readonly', (store) => store.get(RECORD_ID))
  return !!record && record.expiresAt > Date.now()
}
