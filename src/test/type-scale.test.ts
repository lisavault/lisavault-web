import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The type scale is a closed set.
 *
 * This app previously carried **163 hand-picked font sizes**, including a 10px tier, with no
 * `font-size` on `body` at all. Nobody decided the body text should be 13px — it drifted
 * there one component at a time, which is what happens when the scale is a convention rather
 * than a constraint.
 *
 * So: no arbitrary `text-[Npx]` anywhere. Use `text-caption` (14) / `text-secondary` (15) /
 * `text-body` (16) / `text-lead` (18), or a heading utility (scale raised one step 2026-11-13). If none fit, fix the scale in
 * `index.css` rather than adding a one-off here.
 */

const SRC = resolve(__dirname, '..')

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) return walk(full)
    return full.endsWith('.tsx') || full.endsWith('.ts') ? [full] : []
  })
}

describe('type scale', () => {
  it('has no arbitrary text-[Npx] sizes left in the codebase', () => {
    const offenders: string[] = []

    for (const file of walk(SRC)) {
      if (file.includes('/test/')) continue
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const m = line.match(/text-\[\d+px\]/g)
          if (m) offenders.push(`${file.replace(SRC, 'src')}:${i + 1} → ${m.join(', ')}`)
        })
    }

    expect(offenders, `Use the named scale instead:\n${offenders.join('\n')}`).toEqual([])
  })

  it('defines the whole scale, and nothing below 13px', () => {
    const css = readFileSync(join(SRC, 'index.css'), 'utf8')
    for (const name of ['caption', 'secondary', 'body', 'lead']) {
      expect(css, `--text-${name} missing`).toContain(`--text-${name}:`)
    }

    // 13px is the floor. Anything smaller is unreadable next to a `text-subtle` colour,
    // which is exactly the pairing that shipped on 58 elements.
    const sizes = [...css.matchAll(/--text-[a-z]+:\s*(\d+)px/g)].map((m) => Number(m[1]))
    expect(sizes.length).toBeGreaterThan(0)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(13)
  })
})
