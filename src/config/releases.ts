import data from './releases.json'
import { forPlatform, latestReleased, type Platform, type Release, type ReleaseDoc } from './release-rules'

/**
 * Typed access to releases.json for the app. Unreleased entries are never shown to users —
 * they are notes being collected for the next version.
 */
export const RELEASE_DOC = data as ReleaseDoc

export const publishedReleases = (platform?: Platform): Release[] =>
  (platform ? forPlatform(RELEASE_DOC, platform) : RELEASE_DOC.releases).filter((r) => r.status !== 'unreleased')

/** The web app's own version — what it says it is, and what the "What's new" dot compares. */
export const WEB_VERSION = latestReleased(RELEASE_DOC, 'web')?.version ?? '0.0.0'

/**
 * The home-page "New" badge: the newest published WEB release that has a headline, if it is
 * at most `days` old. Expires on its own, so the badge can never go stale.
 */
export function currentAnnouncement(now: Date = new Date(), days = 30): Release | undefined {
  const r = publishedReleases('web').find((x) => x.headline)
  if (!r?.date) return undefined
  const age = (now.getTime() - Date.parse(`${r.date}T00:00:00+05:30`)) / 86_400_000
  return age >= 0 && age <= days ? r : undefined
}

const SEEN_KEY = 'lisavault.releases.seen'

/** True when this browser has not opened the release notes since the current web version. */
export function hasUnseenRelease(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== WEB_VERSION
  } catch {
    return false
  }
}

export function markReleasesSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, WEB_VERSION)
  } catch {
    /* private mode — the dot simply comes back */
  }
}
