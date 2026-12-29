// Renders scripts/og/og-card.html to public/og.png (1200×630) with headless Chrome.
// The logo is the real favicon.svg, inlined as a data URI ({{LOGO}}) so it cannot fail to load.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const here = fileURLToPath(new URL('.', import.meta.url))
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const out = resolve(here, '../../public/og.png')
const svg = readFileSync(resolve(here, '../../public/favicon.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim()
const logo = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
const tmp = resolve(here, '.og-card.rendered.html')
writeFileSync(tmp, readFileSync(resolve(here, 'og-card.html'), 'utf8').replaceAll('{{LOGO}}', logo))
try {
  execFileSync(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
    '--window-size=1200,630', '--virtual-time-budget=3000', `--screenshot=${out}`, `file://${tmp}`,
  ], { stdio: 'ignore' })
} finally { rmSync(tmp, { force: true }) }
console.log('wrote', out)
