import { env } from '@/config/env'
import { postBySlug, posts } from '@/content/blog'

/**
 * Title, description and canonical address of every public page — the ONE table both the
 * build-time prerender (`src/prerender.tsx`) and the browser (`RouteMeta` in `App.tsx`) read,
 * so a page's title in search results and in its tab cannot disagree.
 *
 * 🔴 The canonical host is `www.lisavault.com`: Vercel answers the bare domain with a 308 to
 * `www.`, and a sitemap or canonical link that points at a redirect is one search engines
 * discount. If the primary domain is ever switched in Vercel, change `CANONICAL_ORIGIN`,
 * `public/sitemap.xml` and `public/robots.txt` together (`src/test/prerender.test.ts` checks).
 */
export const CANONICAL_ORIGIN = 'https://www.lisavault.com'

export interface PageMeta {
  path: string
  title: string
  description: string
}

const brand = env.brandName
const DEFAULT_TITLE = `${brand} — ${env.brandTagline}`
const DEFAULT_DESCRIPTION =
  `${brand} is an end-to-end encrypted password manager. Your vault is encrypted on your own device with a key we never receive — and a Recovery Kit gets you back in if you forget your master password.`

/** Public pages that are prerendered to static HTML and listed in the sitemap. */
export const PUBLIC_PAGES: PageMeta[] = [
  { path: '/', title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION },
  {
    path: '/security',
    title: `Security — how ${brand} protects your vault`,
    description: `How ${brand} encrypts your vault, what our server can and cannot see, the limits we have not fixed yet, and how to check our claims yourself.`,
  },
  {
    path: '/pricing',
    title: `Pricing — ${brand}`,
    description: `${brand} is free with unlimited items, an authenticator, password health and breach checks. Premium and Family add files, emergency access and sharing.`,
  },
  {
    path: '/downloads',
    title: `Downloads — ${brand} for web, Android and Chrome`,
    description: `Get ${brand} on the web, on Android from Google Play, and as a browser extension for Chrome, Edge, Brave, Opera and Arc.`,
  },
  {
    path: '/ai-agents',
    title: `${brand} for AI agents — use secrets without seeing them`,
    description: `Let Claude Code, Cursor and other AI agents run commands with your passwords while the secrets stay out of the conversation. One folder per agent, you approve each use.`,
  },
  {
    path: '/releases',
    title: `What’s new — ${brand}`,
    description: `Release notes for the ${brand} web app, Android app and browser extension.`,
  },
  {
    path: '/blog',
    title: `Blog — ${brand}`,
    description: `How ${brand} works, the threats a password manager protects against, and the limits we would rather state than hide.`,
  },
  ...posts.map((p) => ({ path: `/blog/${p.slug}`, title: `${p.title} — ${brand}`, description: p.description })),
  {
    path: '/privacy',
    title: `Privacy policy — ${brand}`,
    description: `What ${brand} collects, what it cannot see, and how to delete your account.`,
  },
  { path: '/terms', title: `Terms of service — ${brand}`, description: `The terms for using ${brand}.` },
  {
    path: '/refund',
    title: `Cancellation and refunds — ${brand}`,
    description: `How to cancel a ${brand} plan and when you get your money back.`,
  },
  { path: '/contact', title: `Contact — ${brand}`, description: `How to reach the ${brand} team.` },
]

const byPath = new Map(PUBLIC_PAGES.map((p) => [p.path, p]))

/** Meta for any path; pages outside the table (the vault, sign-in…) get the site default. */
export function metaFor(pathname: string): PageMeta {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const hit = byPath.get(path)
  if (hit) return hit
  if (path.startsWith('/blog/') && !postBySlug(path.slice(6))) return byPath.get('/blog')!
  return { path, title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION }
}

export const canonicalUrl = (path: string): string => CANONICAL_ORIGIN + (path === '/' ? '/' : path)

/** Public pages that are useful in search but are not prerendered (they are app screens). */
const EXTRA_SITEMAP_PATHS = ['/send']

/** `sitemap.xml`, generated from the table at build time so it cannot fall behind it. */
export function sitemapXml(): string {
  const dated = new Map(posts.map((p) => [`/blog/${p.slug}`, p.date]))
  const urls = [...PUBLIC_PAGES.map((p) => p.path), ...EXTRA_SITEMAP_PATHS].map((path) => {
    const lastmod = dated.get(path)
    return `  <url><loc>${canonicalUrl(path)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}
