import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Colour contrast, computed from index.css rather than eyeballed.
 *
 * This exists because three token pairs shipped below WCAG AA and nobody noticed: `--subtle`
 * failed in both themes, `--success`/`--warning` failed on light, and `--danger` failed on
 * dark. Contrast is arithmetic, so it should be a test, not a review comment.
 *
 * Two traps this encodes:
 *
 *  1. **Check every background a token actually sits on, not just `canvas`.** In the dark
 *     theme `--surface` is *lighter* than `--canvas`, so a value solved against canvas alone
 *     still fails on cards. That is exactly the bug this file was written after.
 *  2. **Semantic colours are read on their own `-soft` background**, which is the tightest
 *     pairing they have — not on the page background.
 */

const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8')

/** Pull `--name: oklch(L C H)` out of a given `:root` / `.dark` block. */
function tokens(block: string): Record<string, [number, number, number]> {
  const out: Record<string, [number, number, number]> = {}
  const re = /--([a-z-]+):\s*oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(block))) out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])]
  return out
}

// Split on the `.dark {` RULE, not the first occurrence of the string — `.dark` also
// appears in the `@custom-variant` declaration above `:root`, which silently left the
// light palette parsing as empty.
const darkStart = css.indexOf('.dark {')
const light = tokens(css.slice(0, darkStart))
const dark = tokens(css.slice(darkStart))

function toLinearRgb([L, C, H]: [number, number, number]): [number, number, number] {
  const a = C * Math.cos((H * Math.PI) / 180)
  const b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  return [
    clamp(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    clamp(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    clamp(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

function contrast(fg: [number, number, number], bg: [number, number, number]): number {
  const lum = (c: [number, number, number]) => {
    const [r, g, b] = toLinearRgb(c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const AA_TEXT = 4.5
const AA_NON_TEXT = 3.0 // WCAG 2.1 SC 1.4.11 — focus rings, control boundaries

const SURFACES = ['canvas', 'surface', 'raised', 'sunken'] as const

describe.each([
  ['light', light],
  ['dark', dark],
])('%s theme', (_name, t) => {
  it.each(['fg', 'muted', 'subtle'])(
    'text token "%s" meets AA on every background',
    (name) => {
      for (const bg of SURFACES) {
        expect(
          contrast(t[name], t[bg]),
          `--${name} on --${bg}`,
        ).toBeGreaterThanOrEqual(AA_TEXT)
      }
    },
  )

  it.each(['success', 'warning', 'danger'])(
    'semantic token "%s" meets AA on canvas and on its own -soft background',
    (name) => {
      for (const bg of ['canvas', `${name}-soft`]) {
        expect(contrast(t[name], t[bg]), `--${name} on --${bg}`).toBeGreaterThanOrEqual(AA_TEXT)
      }
    },
  )

  it('solid brand fills carry their foreground text at AA', () => {
    // --brand does two jobs and they pull opposite ways in dark mode: bright enough to
    // read as a link on the page (--brand), dark enough to carry white text as a button
    // fill (--brand-solid). White on the *link* lavender is only 3.32:1, which is why the
    // button briefly had near-black text and looked wrong.
    for (const fill of ['brand-solid', 'brand-solid-hover']) {
      expect(contrast(t['brand-fg'], t[fill]), `--brand-fg on --${fill}`).toBeGreaterThanOrEqual(
        AA_TEXT,
      )
    }
  })

  it('anything sitting ON --brand-soft uses --brand-on-soft, which passes', () => {
    // 🔴 --brand does NOT pass here in light mode: brass #906816 on cream #fdefcf is
    // 4.41:1. That pairing shipped in the sidebar and about seven other components until
    // 2026-09-12. --brand-on-soft is the darker step of the same ramp and is the only
    // brand value allowed on this ground.
    expect(
      contrast(t['brand-on-soft'], t['brand-soft']),
      '--brand-on-soft on --brand-soft',
    ).toBeGreaterThanOrEqual(AA_TEXT)
  })

  it('the focus ring is visible against every background', () => {
    for (const bg of SURFACES) {
      expect(contrast(t.brand, t[bg]), `--brand on --${bg}`).toBeGreaterThanOrEqual(AA_NON_TEXT)
    }
  })
})
