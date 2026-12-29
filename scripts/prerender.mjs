/**
 * Prerender the public pages into dist/ after `vite build` (step 3 of `npm run build`).
 *
 * For each page in src/config/page-meta.ts it writes dist/<path>/index.html: the built
 * index.html with that page's markup inside #root and its own <title>, description,
 * canonical link and social tags. Vercel serves a real file before the SPA rewrite, so
 * /security returns its own HTML; every other path still falls back to dist/index.html.
 * Also writes dist/sitemap.xml from the same table.
 *
 * The SSR bundle runs inside jsdom, because a few modules the pages import (theme store,
 * session store) read window/localStorage when they load. Nothing here touches the network.
 */
import { JSDOM } from 'jsdom'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(root, 'dist')
const ssrDir = resolve(root, 'dist-ssr')

const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://www.lisavault.com/' })
const g = globalThis
for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'HTMLElement', 'Node', 'getComputedStyle']) {
  if (!(key in g) || key === 'window' || key === 'document') {
    Object.defineProperty(g, key, { value: key === 'window' ? dom.window : dom.window[key], configurable: true, writable: true })
  }
}
if (!('navigator' in g)) Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true })
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.matchMedia = dom.window.matchMedia

const { render, PUBLIC_PAGES, canonicalUrl, sitemapXml } = await import(pathToFileURL(resolve(ssrDir, 'prerender.js')).href)

const template = readFileSync(resolve(dist, 'index.html'), 'utf8')
const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function replaceOnce(html, pattern, replacement, what) {
  if (!pattern.test(html)) throw new Error(`prerender: ${what} not found in dist/index.html`)
  return html.replace(pattern, replacement)
}

let count = 0
for (const page of PUBLIC_PAGES) {
  const body = render(page.path)
  if (!body.includes('<h1')) throw new Error(`prerender: ${page.path} rendered no <h1> — is the route missing from src/prerender.tsx?`)
  const url = canonicalUrl(page.path)
  let html = template
  html = replaceOnce(html, /<title>[\s\S]*?<\/title>/, `<title>${esc(page.title)}</title>`, '<title>')
  html = replaceOnce(html, /(<meta\s+name="description"\s+content=")[^"]*(")/, `$1${esc(page.description)}$2`, 'meta description')
  html = replaceOnce(html, /(<meta property="og:title" content=")[^"]*(")/, `$1${esc(page.title)}$2`, 'og:title')
  html = replaceOnce(html, /(<meta\s+property="og:description"\s+content=")[^"]*(")/, `$1${esc(page.description)}$2`, 'og:description')
  html = replaceOnce(html, /(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`, 'og:url')
  html = replaceOnce(html, /(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`, 'canonical')
  html = replaceOnce(html, /<div id="root"><\/div>/, `<div id="root">${body}</div>`, '#root')
  const out = page.path === '/' ? resolve(dist, 'index.html') : resolve(dist, `.${page.path}`, 'index.html')
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, html)
  count++
}

writeFileSync(resolve(dist, 'sitemap.xml'), sitemapXml())
rmSync(ssrDir, { recursive: true, force: true })
console.log(`prerendered ${count} pages + sitemap.xml`)
dom.window.close()
