/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

import { App } from '@/App'
import { business, unfilledValues } from '@/config/business'
import { env } from '@/config/env'

/**
 * The legal pages required by the payment gateway's website review.
 *
 * These tests exist because of how this failure looks from outside: the SPA rewrite
 * serves index.html for every path, and an unregistered route hits the `<Route path="*">`
 * catch-all and renders the LANDING PAGE. So `curl -o /dev/null -w %{http_code} /terms`
 * answers 200 whether the page exists or not, and the site looks compliant while having
 * no terms at all. Asserting on the heading is the only way to tell the difference.
 */

const at = (path: string) => {
  window.history.pushState({}, '', path)
  render(<App />)
}

afterEach(() => {
  cleanup()
  window.history.pushState({}, '', '/')
})

describe('legal pages', () => {
  it('serves the Terms of Service at /terms, not the landing page', async () => {
    at('/terms')

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /terms of service/i })).toBeInTheDocument()
    })

    // The clause that is the whole reason this page is not boilerplate.
    expect(document.body.textContent).toMatch(/cannot reset your master password/i)
    // Prices a gateway will look for.
    expect(document.body.textContent).toMatch(/₹99/)
    // A Terms page must always name a counterparty and a venue. Both clauses adapt to
    // whether business.ts is filled in, and the failure mode of that adaptation is a
    // section quietly rendering nothing, so assert each one still says something.
    expect(document.body.textContent).toMatch(/who you are contracting with/i)
    expect(document.body.textContent).toMatch(/"we", "us"/)
    expect(document.body.textContent).toMatch(/governed by the laws of India/i)
    expect(document.body.textContent).toMatch(/exclusive jurisdiction/i)
  })

  it('serves the Cancellation & Refund Policy at /refund', async () => {
    at('/refund')

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /cancellation & refund policy/i }),
      ).toBeInTheDocument()
    })

    expect(document.body.textContent).toMatch(
      new RegExp(`within ${business.refundWindowDays} days`, 'i'),
    )
    // Razorpay asks about shipping even for software; the page answers it.
    expect(document.body.textContent).toMatch(/nothing is shipped/i)
  })

  it('serves Contact us at /contact with a reachable support address', async () => {
    at('/contact')

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /contact us/i })).toBeInTheDocument()
    })

    expect(document.body.textContent).toContain(env.supportEmail)
  })

  /**
   * The registered entity, address and phone do not exist yet, so `business.ts` still
   * holds them as visible `[bracketed placeholders]`. /contact hides its address and
   * phone blocks; /terms rewrites its counterparty and venue clauses. Both are easy to
   * undo by accident — uncomment a block, add a clause that interpolates `business.*` —
   * and the result ships `[City]` to a payment gateway with a green build.
   *
   * This asserts the property directly rather than the mechanism, so it keeps working
   * when the values are filled in: `unfilledValues()` empties out and the loop passes
   * trivially, at which point the real clauses are back on screen and the earlier
   * assertions cover them.
   */
  it.each(['/terms', '/refund', '/contact'])(
    'renders no unfilled [placeholder] on %s',
    async (path) => {
      at(path)

      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
      })

      for (const value of unfilledValues()) {
        expect(document.body.textContent).not.toContain(value)
      }
    },
  )

  it('links all three from the marketing footer', async () => {
    at('/pricing')

    // The pricing page's own heading is an h2 (SectionHeading), so wait on the footer
    // itself — which is what this test is actually about.
    await waitFor(() => {
      expect(document.querySelector('footer')).toBeInTheDocument()
    })

    const hrefs = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('/terms')
    expect(hrefs).toContain('/refund')
    expect(hrefs).toContain('/contact')
    expect(hrefs).toContain('/privacy')
  })
})

describe('/downloads', () => {
  /**
   * Same trap as the legal pages above: the SPA rewrite answers 200 for any path, so a
   * missing route renders the LANDING page and looks fine to curl. The heading is the
   * only thing that tells them apart — and this route is linked from the nav, so a
   * silent fall-through would send every visitor who clicks "Downloads" to the home page.
   */
  it('renders its own page, not the landing page', async () => {
    at('/downloads')
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
        new RegExp(`get ${env.brandName}`, 'i'),
      )
    })
  })

  it('offers the extension by its store link, and names the browsers', async () => {
    at('/downloads')
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    })

    const install = screen.getByRole('link', { name: /add to your browser/i })
    expect(install).toHaveAttribute('href', env.extensionUrl)

    // 🔴 A target="_blank" from a page that can hold a decrypted vault must carry
    // noopener, or the opened tab gets a handle on this window.
    expect(install).toHaveAttribute('rel', expect.stringContaining('noopener'))

    // Chromium-only build: promising "any browser" sends Safari users to a dead end.
    expect(document.body.textContent).toMatch(/chrome, edge, brave, opera and arc/i)
  })

  /**
   * The page must keep saying what does NOT exist. On a security product the caveats are
   * what make the rest credible, and a downloads page implying four shipped apps is the
   * easiest place to quietly overclaim.
   */
  it('still says plainly that iOS is not built', async () => {
    at('/downloads')
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    })
    expect(document.body.textContent).toMatch(/not built/i)
  })

  /** Android went live on Google Play with 1.2.0 — the page must link to the store, not say "testing". */
  it('offers the Android app by its Google Play link', async () => {
    at('/downloads')
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    })
    const play = screen.getByRole('link', { name: /get it on google play/i })
    expect(play).toHaveAttribute('href', 'https://play.google.com/store/apps/details?id=com.lisavaultt.app')
    expect(play).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(document.body.textContent).not.toMatch(/closed testing/i)
  })
})

describe('every marketing page carries the site chrome', () => {
  /**
   * 🔴 There is no layout route. Each marketing page wraps ITSELF in <MarketingLayout>,
   * so one that forgets renders with no nav and no footer — and otherwise works
   * perfectly, which is why it reaches a human rather than a test. /downloads shipped
   * exactly that way: correct content, no way to navigate off it.
   *
   * The real fix is a parent `<Route element={<MarketingLayout />}>` with an <Outlet>,
   * which makes it structural instead of remembered. Until then, this is the net.
   */
  it.each(['/security', '/pricing', '/downloads', '/ai-agents'])('%s renders the nav and footer', async (path) => {
    at(path)

    await waitFor(() => {
      expect(screen.getAllByRole('link', { name: /^security$/i }).length).toBeGreaterThan(0)
    })

    // Exactly one <h1>. /pricing had NONE until 2026-09-13 — it opened with a
    // SectionHeading, which renders an h2, so the page that sells had no top-level
    // heading for a screen reader or a crawler to anchor on.
    expect(screen.getAllByRole('heading', { level: 1 }), `${path} needs exactly one h1`)
      .toHaveLength(1)

    // The nav links that let somebody leave the page they landed on.
    const nav = screen.getAllByRole('link', { name: /^downloads$/i })
    expect(nav.length, `${path} has no Downloads nav link`).toBeGreaterThan(0)
    expect(
      screen.getAllByRole('link', { name: /^pricing$/i }).length,
      `${path} has no Pricing nav link`,
    ).toBeGreaterThan(0)

    // Footer — the legal links are the cheapest thing to assert that only it renders.
    expect(
      screen.getAllByRole('link', { name: /^privacy$/i }).length,
      `${path} has no footer`,
    ).toBeGreaterThan(0)
  })
})

describe('the marketing footer lists no directory badge', () => {
  // Removed 2026-12-12: we never signed up on Buildlist, so a "Featured on
  // Buildlist" badge was a claim that was not true.
  it('shows no Buildlist badge or link', async () => {
    at('/pricing')
    await waitFor(() => {
      expect(document.querySelector('footer')).toBeInTheDocument()
    })
    expect(document.body.innerHTML).not.toMatch(/buildlist/i)
  })
})
