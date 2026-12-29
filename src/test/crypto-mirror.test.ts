/**
 * The public repo `lisavault/lisavault-crypto` must be a byte-for-byte mirror of
 * src/lib/crypto — its README tells the world so. This fails the suite the moment the two
 * differ (fix: node scripts/sync-crypto-repo.mjs, then commit and push the public repo).
 *
 * Skipped where the public repo is not checked out beside this one (e.g. Vercel builds).
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const here = new URL('../..', import.meta.url).pathname
const publicRepo = new URL('../../../lisavault-crypto', import.meta.url).pathname

describe.skipIf(!existsSync(publicRepo))('public crypto repo', () => {
  it('is identical to the shipping crypto code', () => {
    let output = ''
    try {
      output = execFileSync('node', ['scripts/sync-crypto-repo.mjs', '--check'], { cwd: here, encoding: 'utf8', stdio: 'pipe' })
    } catch (err) {
      const e = err as { stderr?: string }
      throw new Error(e.stderr ?? String(err))
    }
    expect(output).toMatch(/matches the shipping code/)
  })
})
