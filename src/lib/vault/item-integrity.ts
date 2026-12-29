import type { ItemSeal } from '@/lib/crypto'

/**
 * Copy and rollback detection for v2 items (2026-12-28). PURE — the caller supplies what
 * this device has seen before and stores what comes back.
 *
 * The seal inside each v2 blob (item id + revision) is authenticated, so the server cannot
 * change it without breaking decryption. What it COULD still do:
 *   copied       show the same sealed item twice (two rows, one item id)
 *   rolled back  serve an older version — a revision lower than this device already saw
 * Both are flagged on the item, never hidden: the person must see that something is
 * wrong. A flagged item does not update the "seen" record, so a bad answer can never
 * become the new baseline.
 *
 * 🔴 Same rules on every platform (Android / iOS mirror this file and its tests).
 */

export type IntegrityIssue = 'copied' | 'rolled_back'

export interface SealedRow {
  rowId: string
  seal: ItemSeal | null
}

/** Item id → highest revision this device has accepted. */
export type SeenRevisions = Record<string, number>

export function checkIntegrity(
  rows: SealedRow[],
  seen: SeenRevisions,
): { issues: Record<string, IntegrityIssue>; seen: SeenRevisions } {
  const issues: Record<string, IntegrityIssue> = {}
  const rowsById = new Map<string, string[]>()
  for (const row of rows) {
    if (!row.seal) continue
    rowsById.set(row.seal.id, [...(rowsById.get(row.seal.id) ?? []), row.rowId])
  }

  const next: SeenRevisions = { ...seen }
  for (const row of rows) {
    if (!row.seal) continue
    const { id, revision } = row.seal
    if ((rowsById.get(id)?.length ?? 0) > 1) {
      issues[row.rowId] = 'copied'
      continue
    }
    const before = seen[id]
    if (before !== undefined && revision < before) {
      issues[row.rowId] = 'rolled_back'
      continue
    }
    next[id] = Math.max(before ?? 0, revision)
  }
  return { issues, seen: next }
}

/** What the person is told. Plain words; no claim about who did it. */
export const INTEGRITY_MESSAGE: Record<IntegrityIssue, string> = {
  copied: 'This item appears more than once in your vault, which should never happen. Treat its contents with care and contact support.',
  rolled_back: 'This is an older version of the item than this device has seen before. A newer change may be missing — check it before relying on it, and contact support.',
}
