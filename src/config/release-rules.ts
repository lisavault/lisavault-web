/**
 * Release-note rules — ONE implementation, used by:
 *   - the /releases page and the "What's new" dot (via ./releases.ts)
 *   - src/test/releases.test.ts
 *   - vite.config.ts (a production web build fails if the web version has no notes)
 *   - bitsaver-extension/scripts/verify.mjs (an extension build fails likewise)
 *   - scripts/release.ts (ship a version, print store text)
 * Android's Gradle build does its own small check in Kotlin script (it cannot run TS).
 *
 * ⚠️ Erasable TypeScript only (no enums, no parameter properties, no imports): Node 24
 * runs this file directly by stripping the types, and that only works for syntax that can
 * simply be deleted.
 */

export const PLATFORMS = ['web', 'android', 'extension'] as const
export type Platform = (typeof PLATFORMS)[number]

export const KINDS = ['new', 'improved', 'fixed', 'security'] as const
export type ChangeKind = (typeof KINDS)[number]

export interface Change {
  kind: ChangeKind
  text: string
}

export interface Release {
  platform: Platform
  version: string
  /** YYYY-MM-DD (IST). Absent only while `status` is "unreleased". */
  date?: string
  status?: 'unreleased'
  /** "testing" = closed testing / not yet in the public store. */
  channel?: 'testing'
  title: string
  /** Optional one-liner for the home-page "New" badge (≤ 60 chars), e.g. "Send: share passwords by link". */
  headline?: string
  changes: Change[]
}

export interface ReleaseDoc {
  releases: Release[]
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
export const MAX_CHANGE_CHARS = 220
export const PLAY_NOTES_LIMIT = 500

/** Words that only make sense inside the company — a user-facing note must never carry them. */
// `bitsaver`/`trakkzy` match as a PREFIX: `bitsaver_users` has no word boundary after it.
const INTERNAL = /(bitsaver|trakkzy)|\b(mongo\w*|atlas|tier-?1|prod(uction)? db|endpoint|controller|e2e|jest|vitest|TODO|FIXME)\b/i
/**
 * Android notes are shown by Google Play. Selling digital goods outside Play Billing — or
 * pointing at where to — gets a listing pulled, so the same words PlanPresentationTest bans
 * on the plan card are banned here.
 */
const PLAY_FORBIDDEN = /(₹|\brs\.?\s?\d|\binr\b|\/month|\bupgrade\b|\bbuy\b|\bsubscribe\b|\bcheckout\b|\bpurchase\b|tap here|https?:\/\/)/i

export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i]
  return 0
}

/** Today's date in India, YYYY-MM-DD — the date a release is stamped with. */
export function todayIst(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)
}

export const forPlatform = (doc: ReleaseDoc, p: Platform): Release[] =>
  doc.releases.filter((r) => r.platform === p)

export const latestReleased = (doc: ReleaseDoc, p: Platform): Release | undefined =>
  forPlatform(doc, p).find((r) => r.status !== 'unreleased')

export const pendingFor = (doc: ReleaseDoc, p: Platform): Release | undefined =>
  forPlatform(doc, p).find((r) => r.status === 'unreleased')

/**
 * Every problem with the release notes, as user-readable lines. Empty = fine.
 * `current` = the version each platform's own version file says right now; pass only the
 * platforms you can read (Vercel builds the web app alone, without its siblings).
 */
export function validateReleases(
  doc: ReleaseDoc,
  current: Partial<Record<Platform, string>> = {},
  today: string = todayIst(),
): string[] {
  const problems: string[] = []
  if (!doc || !Array.isArray(doc.releases)) return ['releases.json has no "releases" array']

  for (const r of doc.releases) {
    const where = `${r.platform ?? '?'} ${r.version ?? '?'}`
    if (!PLATFORMS.includes(r.platform)) problems.push(`${where}: unknown platform`)
    if (!SEMVER.test(r.version ?? '')) problems.push(`${where}: version must look like 1.2.3`)
    if (!r.title?.trim()) problems.push(`${where}: needs a title`)
    if (r.status && r.status !== 'unreleased') problems.push(`${where}: status can only be "unreleased"`)
    if (r.channel && r.channel !== 'testing') problems.push(`${where}: channel can only be "testing"`)
    if (r.status === 'unreleased') {
      if (r.date) problems.push(`${where}: an unreleased entry must not have a date yet`)
    } else if (!DATE.test(r.date ?? '') || Number.isNaN(Date.parse(r.date!))) {
      problems.push(`${where}: needs a date like 2026-11-13`)
    } else if (r.date! > today) {
      problems.push(`${where}: dated in the future (${r.date})`)
    }
    if (!Array.isArray(r.changes) || r.changes.length === 0) problems.push(`${where}: lists no changes`)
    if (r.headline !== undefined) {
      if (!r.headline.trim() || r.headline.length > 60) problems.push(`${where}: headline must be 1–60 characters`)
      if (INTERNAL.test(r.headline)) problems.push(`${where}: headline uses an internal word`)
    }
    for (const c of r.changes ?? []) {
      if (!KINDS.includes(c.kind)) problems.push(`${where}: unknown change kind "${c.kind}"`)
      const text = c.text ?? ''
      if (!text.trim()) problems.push(`${where}: an empty change line`)
      if (text.length > MAX_CHANGE_CHARS) problems.push(`${where}: a change line is over ${MAX_CHANGE_CHARS} characters`)
      if (INTERNAL.test(text) || INTERNAL.test(r.title ?? '')) problems.push(`${where}: uses an internal word ("${(INTERNAL.exec(text) ?? INTERNAL.exec(r.title))?.[0]}")`)
      if (r.platform === 'android' && PLAY_FORBIDDEN.test(text)) {
        problems.push(`${where}: Android notes must not mention prices, buying or links (Play policy) — "${PLAY_FORBIDDEN.exec(text)?.[0]}"`)
      }
    }
  }

  for (const p of PLATFORMS) {
    const list = forPlatform(doc, p)
    // Newest first, strictly decreasing — the page and the "What's new" dot depend on it.
    for (let i = 1; i < list.length; i++) {
      if (compareVersions(list[i - 1].version, list[i].version) <= 0) {
        problems.push(`${p}: ${list[i - 1].version} must come before ${list[i].version} and be higher (newest first, no duplicates)`)
      }
    }
    const pending = list.filter((r) => r.status === 'unreleased')
    if (pending.length > 1) problems.push(`${p}: only one "unreleased" entry is allowed`)
    if (pending.length === 1 && list[0] !== pending[0]) problems.push(`${p}: the "unreleased" entry must be the newest`)

    const version = current[p]
    if (version) {
      const released = latestReleased(doc, p)
      if (!released || released.version !== version) {
        problems.push(
          `${p} is at version ${version} but the newest released note is ${released?.version ?? 'missing'}. ` +
            'Every version that ships needs release notes — run `node scripts/release.ts ship ' + p + '`.',
        )
      }
    }
  }
  return problems
}

const KIND_PREFIX: Record<ChangeKind, string> = { new: 'New', improved: 'Improved', fixed: 'Fixed', security: 'Security' }

/** Store text for one release: Play's "What's new" (500 chars) or the Chrome Web Store notes. */
export function storeNotes(release: Release, limit = PLAY_NOTES_LIMIT): string {
  const lines = release.changes.map((c) => `• ${KIND_PREFIX[c.kind]}: ${c.text}`)
  let out = ''
  for (const line of lines) {
    const next = out ? `${out}\n${line}` : line
    if (next.length > limit) break
    out = next
  }
  return out
}
