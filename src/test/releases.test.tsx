/**
 * @vitest-environment jsdom
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

import { App } from '@/App'
import doc from '@/config/releases.json'
import { currentAnnouncement } from '@/config/releases'
import {
  PLAY_NOTES_LIMIT, storeNotes, validateReleases, type Release, type ReleaseDoc,
} from '@/config/release-rules'

const root = resolve(__dirname, '../..')
const sibling = (p: string) => resolve(root, '..', p)
const DOC = doc as ReleaseDoc

/** Each platform's version as its own build file states it — the thing that actually ships. */
function currentVersions() {
  const out: Record<string, string> = {
    web: JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).version,
  }
  const ext = sibling('bitsaver-extension/package.json')
  if (existsSync(ext)) out.extension = JSON.parse(readFileSync(ext, 'utf8')).version
  const gradle = sibling('bitsaver-android/app/build.gradle.kts')
  if (existsSync(gradle)) out.android = /versionName\s*=\s*"([^"]+)"/.exec(readFileSync(gradle, 'utf8'))?.[1] ?? ''
  return out
}

describe('the real release notes', () => {
  it('are valid and cover the version every platform is at right now', () => {
    expect(validateReleases(DOC, currentVersions())).toEqual([])
  })

  it('fit in Google Play\'s "What\'s new" box', () => {
    for (const r of DOC.releases.filter((x) => x.platform === 'android')) {
      expect(storeNotes(r).length).toBeLessThanOrEqual(PLAY_NOTES_LIMIT)
    }
  })
})

const base = (over: Partial<Release> = {}): Release => ({
  platform: 'web', version: '1.0.0', date: '2026-11-01', title: 'T',
  changes: [{ kind: 'new', text: 'A thing' }], ...over,
})
const check = (releases: Release[], current = {}) => validateReleases({ releases }, current, '2026-11-13')

describe('release rules', () => {
  it('a version that ships without notes is refused', () => {
    expect(check([base()], { web: '1.1.0' }).join()).toMatch(/1\.1\.0 but the newest released note is 1\.0\.0/)
  })

  it('an unreleased entry does not count as notes for a shipped version', () => {
    const r = [base({ version: '1.1.0', status: 'unreleased', date: undefined }), base()]
    expect(check(r, { web: '1.0.0' })).toEqual([])
    expect(check(r, { web: '1.1.0' }).length).toBeGreaterThan(0)
  })

  it('newest first, no duplicates, one unreleased at most and it must be on top', () => {
    expect(check([base(), base({ version: '1.1.0' })]).join()).toMatch(/newest first/)
    expect(check([base(), base()]).join()).toMatch(/no duplicates/)
    expect(check([base({ version: '1.2.0' }), base({ version: '1.1.0', status: 'unreleased', date: undefined })]).join()).toMatch(/must be the newest/)
  })

  it('dates: required once released, never in the future', () => {
    expect(check([base({ date: undefined })]).join()).toMatch(/needs a date/)
    expect(check([base({ date: '2026-12-01' })]).join()).toMatch(/future/)
  })

  it('internal words never reach users', () => {
    for (const text of ['Fixed the bitsaver_users index', 'Mongo migration', 'New endpoint for sync']) {
      expect(check([base({ changes: [{ kind: 'fixed', text }] })]).join()).toMatch(/internal word/)
    }
  })

  it('Android notes cannot mention prices, buying or links — Play policy', () => {
    for (const text of ['Upgrade to Premium for ₹99', 'Subscribe on our website', 'See https://lisavault.com']) {
      expect(check([base({ platform: 'android', changes: [{ kind: 'new', text }] })]).join()).toMatch(/Play policy/)
    }
    // the same words are fine on the web
    expect(check([base({ changes: [{ kind: 'new', text: 'Subscribe monthly or yearly' }] })])).toEqual([])
  })

  it('store notes stop at whole lines under the limit', () => {
    const long = base({ changes: Array.from({ length: 10 }, (_, i) => ({ kind: 'new' as const, text: `Change ${i} `.padEnd(90, 'x') })) })
    const notes = storeNotes(long)
    expect(notes.length).toBeLessThanOrEqual(PLAY_NOTES_LIMIT)
    expect(notes.endsWith('x')).toBe(true)
  })
})

describe('home-page "New" badge', () => {
  const shipped = DOC.releases.find((r) => r.platform === 'web' && r.headline && !r.status)!
  const day = (n: number) => new Date(Date.parse(`${shipped.date}T12:00:00+05:30`) + n * 86_400_000)

  it('shows the newest headline for 30 days after release, then disappears on its own', () => {
    expect(currentAnnouncement(day(0))?.headline).toBe(shipped.headline)
    expect(currentAnnouncement(day(29))?.headline).toBe(shipped.headline)
    expect(currentAnnouncement(day(31))).toBeUndefined()
  })
})

const at = (path: string) => {
  window.history.pushState({}, '', path)
  render(<App />)
}
afterEach(cleanup)

describe('/releases page', () => {
  it('renders, with one h1 and the site nav', async () => {
    at('/releases')
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: /what’s new/i })).toBeTruthy())
    expect(document.querySelectorAll('h1')).toHaveLength(1)
    expect(screen.getAllByRole('link', { name: /pricing/i }).length).toBeGreaterThan(0)
  })

  it('is in the top navigation of every marketing page', async () => {
    at('/security')
    await waitFor(() => expect(screen.getAllByRole('link', { name: /what’s new/i }).length).toBeGreaterThan(0))
    expect(screen.getAllByRole('link', { name: /what’s new/i }).some((a) => a.getAttribute('href') === '/releases')).toBe(true)
  })

  it('?platform=android shows only Android, and never an unreleased entry', async () => {
    at('/releases?platform=android')
    await waitFor(() => expect(screen.getByText('LisaVault for Android')).toBeTruthy())
    expect(screen.queryByText('Send')).toBeNull()
    expect(screen.queryByText('Longer idle timeout')).toBeNull()
  })

  it('embed mode (what the Android app opens) carries no link to Pricing', async () => {
    at('/releases?platform=android&embed=1')
    await waitFor(() => expect(screen.getByText('LisaVault for Android')).toBeTruthy())
    expect(screen.queryByRole('link', { name: /pricing/i })).toBeNull()
  })
})
