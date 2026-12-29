// Renders public/favicon.svg into the raster icons search engines and phones need:
//
//   public/favicon.ico          16 + 32 + 48 px (PNG-in-ICO) — the path Google and old
//                               browsers fetch when nothing else works
//   public/favicon-192.png      192 px — a multiple of 48, which Google Search asks for
//   public/apple-touch-icon.png 180 px, FULL-BLEED (iOS rounds the corners itself and
//                               would paint transparent corners black)
//
// Why these exist: until 2026-12-26 the site had only the SVG, and /favicon.ico fell
// through vercel.json's SPA rewrite to the landing page (HTTP 200, text/html), so Google
// showed a blank globe beside lisavault.com in results. Re-run whenever favicon.svg
// changes, and bump the ?v= in index.html.
//
// Needs headless Chrome (rendering) and macOS `sips` (downscaling); no npm dependency.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'

const here = fileURLToPath(new URL('.', import.meta.url))
const pub = resolve(here, '../../public')
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const svg = readFileSync(join(pub, 'favicon.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim()
// Only the outer squircle carries rx="7"; the keyhole bar uses rx="1.7".
if ((svg.match(/rx="7"/g) ?? []).length !== 1) throw new Error('favicon.svg changed shape — update render-icons.mjs')
const fullBleed = svg.replace('rx="7"', 'rx="0"')

const work = mkdtempSync(join(tmpdir(), 'lv-icons-'))
const MASTER = 512

function render(source, out) {
  const page = join(work, 'page.html')
  const uri = `data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}`
  writeFileSync(page, `<!doctype html><style>html,body{margin:0;background:transparent}img{display:block;width:${MASTER}px;height:${MASTER}px}</style><img src="${uri}">`)
  execFileSync(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000',
    `--window-size=${MASTER},${MASTER}`, '--virtual-time-budget=2000', `--screenshot=${out}`, `file://${page}`,
  ], { stdio: 'ignore' })
}

function resize(src, px, out) {
  execFileSync('sips', ['-z', String(px), String(px), src, '--out', out], { stdio: 'ignore' })
  return out
}

// An ICO whose entries are PNGs (supported everywhere since Vista; what Google reads).
function ico(pngs) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4)
  const dir = Buffer.alloc(16 * pngs.length)
  let offset = 6 + dir.length
  pngs.forEach(({ px, data }, i) => {
    const o = i * 16
    dir.writeUInt8(px >= 256 ? 0 : px, o); dir.writeUInt8(px >= 256 ? 0 : px, o + 1)
    dir.writeUInt8(0, o + 2); dir.writeUInt8(0, o + 3)
    dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6)
    dir.writeUInt32LE(data.length, o + 8); dir.writeUInt32LE(offset, o + 12)
    offset += data.length
  })
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)])
}

try {
  const master = join(work, 'master.png')
  const masterBleed = join(work, 'master-bleed.png')
  render(svg, master)
  render(fullBleed, masterBleed)

  resize(master, 192, join(pub, 'favicon-192.png'))
  resize(masterBleed, 180, join(pub, 'apple-touch-icon.png'))
  const entries = [16, 32, 48].map((px) => ({ px, data: readFileSync(resize(master, px, join(work, `${px}.png`))) }))
  writeFileSync(join(pub, 'favicon.ico'), ico(entries))
  console.log('wrote favicon.ico, favicon-192.png, apple-touch-icon.png in', pub)
} finally {
  rmSync(work, { recursive: true, force: true })
}
