import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

import { CANONICAL_ORIGIN, PUBLIC_PAGES, canonicalUrl, metaFor, sitemapXml } from '@/config/page-meta'

const root = resolve(__dirname, '../..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf8')

/**
 * The prerender writes one HTML file per page in config/page-meta.ts, and link previews
 * (WhatsApp, LinkedIn, X) read only that file — no JavaScript runs. These pin the pieces a
 * preview needs and the places that must agree on the canonical host.
 */
describe('page meta and prerender', () => {
  it('every public page has a route in the prerender entry', () => {
    const entry = read('src/prerender.tsx')
    for (const page of PUBLIC_PAGES) {
      const route = page.path.startsWith('/blog/') ? '/blog/:slug' : page.path
      expect(entry, `${page.path} is not routed in src/prerender.tsx`).toContain(`path="${route}"`)
    }
  })

  it('titles are unique and descriptions fit a search result', () => {
    expect(new Set(PUBLIC_PAGES.map((p) => p.title)).size).toBe(PUBLIC_PAGES.length)
    for (const p of PUBLIC_PAGES) expect(p.description.length, p.path).toBeLessThanOrEqual(200)
  })

  it('unknown paths fall back to the site default, unknown posts to the blog', () => {
    expect(metaFor('/vault').title).toBe(metaFor('/').title)
    expect(metaFor('/blog/nope').path).toBe('/blog')
    expect(metaFor('/security/').path).toBe('/security')
  })

  it('canonical host is the same in the table, the sitemap, robots.txt and index.html', () => {
    expect(CANONICAL_ORIGIN).toBe('https://www.lisavault.com')
    expect(canonicalUrl('/')).toBe('https://www.lisavault.com/')
    expect(sitemapXml()).not.toMatch(/https:\/\/lisavault\.com/)
    expect(read('public/robots.txt')).toContain(`Sitemap: ${CANONICAL_ORIGIN}/sitemap.xml`)
    const html = read('index.html')
    expect(html).toContain(`<link rel="canonical" href="${CANONICAL_ORIGIN}/" />`)
    expect(html).toContain(`<meta property="og:url" content="${CANONICAL_ORIGIN}/" />`)
  })

  it('index.html carries an absolute preview image that exists at 1200×630', () => {
    const html = read('index.html')
    expect(html).toContain(`<meta property="og:image" content="${CANONICAL_ORIGIN}/og.png" />`)
    expect(html).toContain(`<meta name="twitter:image" content="${CANONICAL_ORIGIN}/og.png" />`)
    const png = readFileSync(resolve(root, 'public/og.png'))
    expect(png.readUInt32BE(16)).toBe(1200) // IHDR width
    expect(png.readUInt32BE(20)).toBe(630) // IHDR height
    expect(png.length).toBeLessThan(300 * 1024) // WhatsApp skips large preview images
  })

  it('vercel.json sends each prerendered page to its own file, before the SPA catch-all', () => {
    // Vercel is not documented to serve /security from security/index.html, so each page
    // gets an explicit rewrite. Add a page or a blog post and this lists what is missing.
    const rewrites: { source: string; destination: string }[] = JSON.parse(read('vercel.json')).rewrites
    const expected = PUBLIC_PAGES.filter((p) => p.path !== '/').map((p) => ({ source: p.path, destination: `${p.path}/index.html` }))
    expect(rewrites.slice(0, -1)).toEqual(expect.arrayContaining(expected))
    expect(rewrites.length - 1).toBe(expected.length)
    expect(rewrites[rewrites.length - 1].destination).toBe('/index.html')
  })

  it('the sitemap is generated, never a stale file in public/', () => {
    expect(existsSync(resolve(root, 'public/sitemap.xml'))).toBe(false)
    expect(read('package.json')).toContain('node scripts/prerender.mjs')
  })
})
