/**
 * LisaVault releases — run with Node 24 directly (it strips the types):
 *
 *   node scripts/release.ts check                     every platform's version has notes?
 *   node scripts/release.ts notes android [1.0.0]     store text (Play "What's new" / Chrome)
 *   node scripts/release.ts ship web                  PREVIEW shipping the pending notes
 *   node scripts/release.ts ship web --apply          …and do it
 *
 * `ship` takes the platform's "unreleased" entry in src/config/releases.json, stamps today's
 * date (IST), and writes its version into that platform's own version file:
 *   web        bitsaver-webfrontend/package.json
 *   extension  bitsaver-extension/package.json        (manifest + zip read it from there)
 *   android    bitsaver-android/app/build.gradle.kts  versionName, and versionCode + 1
 * Then it prints the store text. Nothing is deployed or uploaded — that stays a human step.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  PLATFORMS, latestReleased, pendingFor, storeNotes, todayIst, validateReleases,
  type Platform, type ReleaseDoc,
} from '../src/config/release-rules.ts'

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const RELEASES = resolve(web, 'src/config/releases.json')
const FILES: Record<Platform, string> = {
  web: resolve(web, 'package.json'),
  extension: resolve(web, '../bitsaver-extension/package.json'),
  android: resolve(web, '../bitsaver-android/app/build.gradle.kts'),
}

const readDoc = (): ReleaseDoc => JSON.parse(readFileSync(RELEASES, 'utf8'))

function currentVersion(p: Platform): string | undefined {
  if (!existsSync(FILES[p])) return undefined
  const text = readFileSync(FILES[p], 'utf8')
  if (p === 'android') return /versionName\s*=\s*"([^"]+)"/.exec(text)?.[1]
  return JSON.parse(text).version
}

function writeVersion(p: Platform, version: string): string {
  const file = FILES[p]
  const text = readFileSync(file, 'utf8')
  if (p === 'android') {
    const code = Number(/versionCode\s*=\s*(\d+)/.exec(text)?.[1])
    if (!Number.isInteger(code)) throw new Error('Could not find versionCode in build.gradle.kts')
    writeFileSync(file, text
      .replace(/versionCode\s*=\s*\d+/, `versionCode = ${code + 1}`)
      .replace(/versionName\s*=\s*"[^"]+"/, `versionName = "${version}"`))
    return `versionName ${version}, versionCode ${code} → ${code + 1}`
  }
  const pkg = JSON.parse(text)
  pkg.version = version
  writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n')
  return `version ${version}`
}

const asPlatform = (v: string | undefined): Platform => {
  if (!PLATFORMS.includes(v as Platform)) {
    console.error(`Platform must be one of: ${PLATFORMS.join(', ')}`)
    process.exit(2)
  }
  return v as Platform
}

const [cmd, arg, ...rest] = process.argv.slice(2)
const doc = readDoc()

if (cmd === 'check') {
  const current: Partial<Record<Platform, string>> = {}
  for (const p of PLATFORMS) {
    const v = currentVersion(p)
    if (v) current[p] = v
  }
  const problems = validateReleases(doc, current)
  for (const p of PLATFORMS) {
    const pending = pendingFor(doc, p)
    console.log(`${p.padEnd(9)} at ${current[p] ?? '?'}${pending ? `  · next: ${pending.version} (${pending.changes.length} change${pending.changes.length === 1 ? '' : 's'} waiting)` : ''}`)
  }
  if (problems.length) {
    console.error('\n✗ ' + problems.join('\n✗ '))
    process.exit(1)
  }
  console.log('\n✓ Release notes are complete.')
} else if (cmd === 'notes') {
  const p = asPlatform(arg)
  const version = rest[0]
  const release = version ? doc.releases.find((r) => r.platform === p && r.version === version) : (pendingFor(doc, p) ?? latestReleased(doc, p))
  if (!release) {
    console.error(`No ${p} release ${version ?? ''} found.`)
    process.exit(1)
  }
  const limit = p === 'android' ? 500 : 5000
  console.log(`${p} ${release.version}${release.status ? ' (unreleased)' : ''} — ${limit === 500 ? 'Google Play "What\'s new"' : 'store notes'}:\n`)
  console.log(storeNotes(release, limit))
} else if (cmd === 'ship') {
  const p = asPlatform(arg)
  const apply = rest.includes('--apply')
  const pending = pendingFor(doc, p)
  if (!pending) {
    console.error(`Nothing to ship: ${p} has no "unreleased" entry in releases.json. Add the notes first.`)
    process.exit(1)
  }
  const from = currentVersion(p)
  const date = todayIst()
  console.log(`${apply ? 'SHIPPING' : 'PREVIEW (nothing written — add --apply)'}: ${p} ${from ?? '?'} → ${pending.version}, dated ${date}\n`)
  console.log(storeNotes(pending, p === 'android' ? 500 : 5000))
  if (apply) {
    delete pending.status
    pending.date = date
    const ordered = { ...pending, date } // keep keys readable: platform, version, date, …
    doc.releases[doc.releases.indexOf(pending)] = {
      platform: ordered.platform, version: ordered.version, date: ordered.date,
      ...(ordered.channel ? { channel: ordered.channel } : {}),
      title: ordered.title, changes: ordered.changes,
    }
    const problems = validateReleases(doc, { [p]: pending.version })
    if (problems.length) {
      console.error('\n✗ Not shipped — the result would be invalid:\n✗ ' + problems.join('\n✗ '))
      process.exit(1)
    }
    writeFileSync(RELEASES, JSON.stringify(doc, null, 2) + '\n')
    console.log(`\n✓ releases.json updated · ${writeVersion(p, pending.version)}`)
    console.log('  Next: build and upload/deploy as usual, then commit, and publish the public code:')
    console.log(`  🔴 node scripts/export-public.mjs ${p} --push   (keeps github.com/lisavault/lisavault-${p} in step with what shipped)`)
  }
} else {
  console.log('Usage: node scripts/release.ts check | notes <platform> [version] | ship <platform> [--apply]')
  process.exit(cmd ? 2 : 0)
}
