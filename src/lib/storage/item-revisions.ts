import type { SeenRevisions } from '@/lib/vault/item-integrity'

/**
 * The highest revision this browser has accepted for each v2 item, per account.
 *
 * Holds only random item ids and numbers — no item content, no email address (keyed by the
 * account's id). Kept across lock and reloads; REMOVED on sign-out (`forgetSeenRevisions`),
 * because sign-out must leave no trace of an account in this browser.
 */
const keyFor = (userId: string) => `lisavault.itemrev.${userId}`

export function loadSeenRevisions(userId: string | null | undefined): SeenRevisions {
  if (!userId) return {}
  try {
    const raw = localStorage.getItem(keyFor(userId))
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? (parsed as SeenRevisions) : {}
  } catch {
    return {}
  }
}

export function saveSeenRevisions(userId: string | null | undefined, seen: SeenRevisions): void {
  if (!userId) return
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(seen))
  } catch {
    // Storage full or blocked: detection degrades to this session only, nothing breaks.
  }
}

/** Sign-out: drop every account's revision memory from this browser. */
export function forgetSeenRevisions(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('lisavault.itemrev.')) localStorage.removeItem(key)
    }
  } catch {
    // Storage blocked: nothing was stored either.
  }
}
