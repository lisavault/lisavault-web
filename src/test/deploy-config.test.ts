import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Deployment configuration guards.
 *
 * These assert things that cannot be caught by typecheck, build, or any UI test, but
 * that break the deployed site completely — each one has already happened once:
 *
 *   - A CSP without 'wasm-unsafe-eval' blocks Argon2id (WebAssembly), so nobody can
 *     sign in or sign up. It surfaced as "check your email and master password".
 *   - A CSP whose connect-src omits the API origin blocks every request.
 *   - A missing SPA rewrite 404s every deep link and every refresh.
 */

const vercelConfig = JSON.parse(
  readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'),
) as {
  rewrites: { source: string; destination: string }[]
  headers: { source: string; headers: { key: string; value: string }[] }[]
}

const envProduction = readFileSync(new URL('../../.env.production', import.meta.url), 'utf8')

const csp = vercelConfig.headers
  .flatMap((entry) => entry.headers)
  .find((header) => header.key === 'Content-Security-Policy')!.value

describe('vercel.json Content-Security-Policy', () => {
  it("allows WebAssembly — Argon2id cannot run without 'wasm-unsafe-eval'", () => {
    const scriptSrc = csp.match(/script-src([^;]*)/)![1]
    expect(scriptSrc).toContain("'wasm-unsafe-eval'")
  })

  it("does NOT grant blanket 'unsafe-eval'", () => {
    // 'wasm-unsafe-eval' permits WASM only. Widening to 'unsafe-eval' would re-enable
    // eval() for JavaScript and gut XSS protection on an app holding decrypted vaults.
    const scriptSrc = csp.match(/script-src([^;]*)/)![1]
    expect(scriptSrc).not.toMatch(/'unsafe-eval'/)
  })

  it('allows connections to the API origin the build actually uses', () => {
    const apiBase = envProduction.match(/^VITE_API_BASE=(\S+)/m)![1]
    const origin = new URL(apiBase).origin
    const connectSrc = csp.match(/connect-src([^;]*)/)![1]
    expect(connectSrc).toContain(origin)
  })

  it('lets no third party serve images — a website icon tells its server which site is saved', () => {
    // Until 2026-12-14 the web vault loaded icons from Google's favicon service. Images may
    // come only from ourselves, data: URLs, and Razorpay (its checkout iframe).
    const imgSrc = csp.match(/img-src([^;]*)/)![1].trim().split(/\s+/)
    expect(imgSrc.sort()).toEqual(["'self'", 'data:', 'https://*.razorpay.com'].sort())
  })

  it('allows the breach-check endpoint', () => {
    expect(csp).toContain('https://api.pwnedpasswords.com')
  })

  it('forbids framing — a vault must not be clickjackable', () => {
    expect(csp).toContain("frame-ancestors 'none'")
  })

  /**
   * Razorpay Checkout is a third-party script that opens a payment iframe. Under the
   * original policy — `script-src 'self'` and no `frame-src` at all — the script would
   * not load and the frame would not render, so **every checkout would fail silently in
   * production while working perfectly in dev**, where no CSP is applied. That is the
   * worst shape of bug this file exists to prevent.
   */
  describe('Razorpay Checkout', () => {
    const directive = (name: string) => csp.match(new RegExp(`(?:^|;)\\s*${name}([^;]*)`))?.[1] ?? ''

    it('lets checkout.js load', () => {
      expect(directive('script-src')).toContain('https://checkout.razorpay.com')
    })

    it('lets the payment iframe render', () => {
      // Absent entirely, frame-src falls back to default-src ('self') and the modal is
      // blank — which looks like a broken payment, not a policy problem.
      expect(directive('frame-src')).toContain('https://*.razorpay.com')
    })

    it('lets checkout talk to Razorpay', () => {
      expect(directive('connect-src')).toContain('https://*.razorpay.com')
    })

    it('allows the bank redirect a 3-D Secure flow performs', () => {
      expect(directive('form-action')).toContain('https://*.razorpay.com')
    })

    /**
     * The widening is scoped to Razorpay's own hosts and nothing else. A wildcard here
     * would let any origin serve script to a page that holds decrypted vault items.
     */
    it('does not open the policy to arbitrary origins', () => {
      const scriptSrc = directive('script-src')
      expect(scriptSrc).not.toMatch(/(^|\s)\*(\s|$)/)
      expect(scriptSrc).not.toContain("'unsafe-inline'")
      expect(scriptSrc).not.toContain('https: ')
      // Every non-keyword source must be an https origin we named on purpose.
      const allowed = ["'self'", "'wasm-unsafe-eval'", 'https://checkout.razorpay.com']
      scriptSrc.trim().split(/\s+/).forEach((source) => {
        expect(allowed).toContain(source)
      })
    })
  })
})

describe('vercel.json schema shape', () => {
  /**
   * Vercel validates vercel.json strictly and **fails the deployment** on any unknown
   * property. JSON has no comments, and an attempt to document the CSP inline with a
   * `"//"` key broke the build with:
   *
   *   `headers[0].headers[0]` should NOT have additional property `//`
   *
   * Explanations belong in this file — never inside vercel.json.
   */
  const ALLOWED = {
    rewrite: new Set(['source', 'destination', 'has', 'missing', 'statusCode']),
    headerEntry: new Set(['source', 'headers', 'has', 'missing']),
    header: new Set(['key', 'value']),
  }

  const offending = (object: object, allowed: Set<string>, where: string): string[] =>
    Object.keys(object)
      .filter((key) => !allowed.has(key))
      .map((key) => `${where}: "${key}"`)

  it('has no properties Vercel would reject', () => {
    const problems: string[] = []

    vercelConfig.rewrites.forEach((rewrite, i) => {
      problems.push(...offending(rewrite, ALLOWED.rewrite, `rewrites[${i}]`))
    })
    vercelConfig.headers.forEach((entry, i) => {
      problems.push(...offending(entry, ALLOWED.headerEntry, `headers[${i}]`))
      entry.headers.forEach((header, j) => {
        problems.push(...offending(header, ALLOWED.header, `headers[${i}].headers[${j}]`))
      })
    })

    expect(problems).toEqual([])
  })
})

describe('vercel.json routing', () => {
  it('rewrites app routes to index.html so deep links work', () => {
    const rewrite = vercelConfig.rewrites.find((r) => r.destination === '/index.html')
    expect(rewrite).toBeDefined()
    // Must not swallow the built assets.
    expect(rewrite!.source).toContain('assets')
  })
})

describe('.env.production', () => {
  it('does not point at localhost', () => {
    const apiBase = envProduction.match(/^VITE_API_BASE=(\S+)/m)![1]
    expect(apiBase).not.toMatch(/localhost|127\.0\.0\.1/)
    expect(apiBase.startsWith('https://')).toBe(true)
  })
})

describe('the favicon is the brand mark', () => {
  const favicon = readFileSync(new URL('../../public/favicon.svg', import.meta.url), 'utf8')

  /**
   * What shipped until 2026-09-12 was a violet lightning bolt with blue glows and 9.5 KB
   * of Gaussian-blur filters — a starter-template leftover that was never our logo, in
   * colours found nowhere in the product. It survived the whole violet→navy repaint
   * because nothing ever looked at it.
   */
  it('carries no colour from outside the brand', () => {
    const strays = ['863bff', '7e14ff', '47bfff', 'ede6ff', '5b3df5', '6d3ce0']
    const found = strays.filter((hex) => favicon.toLowerCase().includes(hex))
    expect(found, `favicon still contains ${found.join(', ')}`).toEqual([])
  })

  it('uses the brand gold and the near-black label colour', () => {
    expect(favicon).toContain('#edba41') // --brand-solid
    expect(favicon).toContain('#07101c') // --brand-fg
  })

  /**
   * The shield is placed with a transform rather than re-drawn, so it cannot drift from
   * `components/ui/logo.tsx`. If that path ever changes, this fails and says so.
   */
  it('reuses the canonical shield path, not a copy of its own', () => {
    const logo = readFileSync(new URL('../components/ui/logo.tsx', import.meta.url), 'utf8')
    const shield = 'M16 2.5 4.5 7.2v9.1c0 6.4 4.6 11.5 11.5 13.2 6.9-1.7 11.5-6.8 11.5-13.2V7.2L16 2.5Z'
    expect(logo, 'the canonical path moved — update the favicon too').toContain(shield)
    expect(favicon).toContain(shield)
  })

  it('stays small enough to be a favicon', () => {
    // The old one was 9,522 bytes of blur filters for a 16px icon.
    expect(favicon.length).toBeLessThan(3000)
  })
})

describe('the favicon link is cache-busted', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')

  /**
   * Browsers cache favicons in a store separate from the HTTP cache, which survives a
   * hard reload. Without a versioned URL, a changed icon never reaches anyone who has
   * already visited — no matter how many times the site is deployed.
   */
  it('carries a version query so a changed icon actually reaches returning visitors', () => {
    const links = html.match(/<link rel="(?:icon|apple-touch-icon)"[^>]*>/g) ?? []
    expect(links.length, 'no icon links found').toBeGreaterThanOrEqual(4)
    for (const link of links) {
      expect(link, 'every icon href needs a ?v= so the browser refetches it').toMatch(/href="\/[\w.-]+\?v=\d+"/)
    }
    expect(html).toMatch(/favicon\.svg\?v=\d+/)
  })
})

/**
 * Google Search shows a site's icon only if it can fetch a real image of at least 48 px.
 * Until 2026-12-26 the site had only the SVG and /favicon.ico fell through vercel.json's
 * SPA rewrite to the landing page (HTTP 200, text/html), so results showed a blank globe.
 * Vercel serves a real file before any rewrite, so these files existing IS the fix.
 * Regenerate them with `node scripts/icons/render-icons.mjs` when favicon.svg changes.
 */
describe('raster icons exist for search engines and home screens', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const pub = (name: string) => readFileSync(new URL(`../../public/${name}`, import.meta.url))
  const PNG = [0x89, 0x50, 0x4e, 0x47]
  const pngSize = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)]

  it('favicon.ico is a real icon holding a 48 px image', () => {
    const ico = pub('favicon.ico')
    expect([...ico.subarray(0, 4)], 'not an ICO file').toEqual([0, 0, 1, 0])
    const count = ico.readUInt16LE(4)
    const sizes = Array.from({ length: count }, (_, i) => ico[6 + i * 16] || 256)
    expect(sizes).toContain(48)
  })

  it.each([
    ['favicon-192.png', 192],
    ['apple-touch-icon.png', 180],
  ])('%s is a %i px square PNG and is linked', (name, px) => {
    const png = pub(name)
    expect([...png.subarray(0, 4)], `${name} is not a PNG`).toEqual(PNG)
    expect(pngSize(png)).toEqual([px, px])
    expect(html).toContain(`/${name}?v=`)
  })
})
