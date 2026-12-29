// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import PricingPage from '@/pages/marketing/PricingPage'
import { env } from '@/config/env'

/**
 * The public pricing page.
 *
 * The interval toggle is the part that silently disappears: it renders only when the
 * server says a plan has more than one interval on sale, so an old server build — or a
 * missing plan id — makes yearly vanish with no error anywhere. That is indistinguishable
 * from a frontend bug when you are looking at the page, which is exactly why it needs a
 * test that pins the server contract rather than the pixels.
 */

const PLANS_BOTH = [
  {
    id: 'free',
    name: 'Free',
    priceInr: 0,
    priceUsd: 0,
    pricing: null,
    tagline: 'Everything most people need, forever.',
    highlights: ['Unlimited passwords'],
    available: true,
    intervals: [],
  },
  {
    id: 'premium',
    name: 'Premium',
    priceInr: 99,
    priceUsd: 2,
    period: 'month',
    pricing: { monthly: { priceInr: 99, priceUsd: 2 }, yearly: { priceInr: 990, priceUsd: 20 } },
    tagline: 'For people who want the extras.',
    highlights: ['Attachments'],
    available: true,
    intervals: ['monthly', 'yearly'],
  },
  {
    id: 'family',
    name: 'Family',
    priceInr: 249,
    priceUsd: 5,
    period: 'month',
    pricing: { monthly: { priceInr: 249, priceUsd: 5 }, yearly: { priceInr: 2490, priceUsd: 50 } },
    tagline: 'Up to 6 people.',
    highlights: ['Shared collections'],
    available: true,
    intervals: ['monthly', 'yearly'],
  },
]

const stub = (plans: unknown[], extra: Record<string, unknown> = {}) =>
  vi.fn(async () =>
    new Response(JSON.stringify({ plans, launchPromo: false, checkoutEnabled: true, ...extra }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )

const renderPage = () =>
  render(
    <MemoryRouter>
      <PricingPage />
    </MemoryRouter>,
  )

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('pricing page — billing interval', () => {
  beforeEach(() => vi.stubGlobal('fetch', stub(PLANS_BOTH)))

  it('offers a yearly option when the server sells one', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Premium' })).toBeInTheDocument())

    expect(screen.getByRole('radio', { name: /monthly/i })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /yearly/i })).toBeInTheDocument()
  })

  it('shows monthly prices first', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Premium' })).toBeInTheDocument())

    expect(screen.getByText('₹99')).toBeInTheDocument()
    expect(screen.getByText('₹249')).toBeInTheDocument()
  })

  it('switches the headline price on every card to yearly', async () => {
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Premium' })).toBeInTheDocument())

    await user.click(screen.getByRole('radio', { name: /yearly/i }))

    expect(screen.getByText('₹990')).toBeInTheDocument()
    expect(screen.getByText('₹2,490')).toBeInTheDocument()
  })

  /**
   * 🔴 The reason this page was reported as "showing only monthly plans".
   *
   * The toggle defaults to monthly, so a visitor who never notices it never learns that
   * yearly exists or that it is two months cheaper. Both prices are therefore on screen
   * at once, and the toggle only decides which one is the headline. Deleting the
   * secondary line would silently re-hide the better offer on a page whose entire job is
   * helping somebody decide.
   */
  it('shows the yearly price WITHOUT touching the toggle', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Premium' })).toBeInTheDocument())

    // Monthly is the headline...
    expect(screen.getByText('₹99')).toBeInTheDocument()
    // ...and yearly is visible anyway, with what it saves.
    expect(screen.getByText(/or ₹990 \/ year/i)).toBeInTheDocument()
    expect(screen.getByText(/or ₹2,490 \/ year/i)).toBeInTheDocument()
    expect(screen.getByText(/save ₹198/i)).toBeInTheDocument()   // 99 × 12 − 990
    expect(screen.getByText(/save ₹498/i)).toBeInTheDocument()   // 249 × 12 − 2490
  })

  it('shows the monthly price too once yearly is selected', async () => {
    const user = userEvent.setup()
    renderPage()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Premium' })).toBeInTheDocument())
    await user.click(screen.getByRole('radio', { name: /yearly/i }))

    expect(screen.getByText(/or ₹99 \/ month/i)).toBeInTheDocument()
    // The concrete saving stays on screen in BOTH states — "two months free" alone
    // makes a reader do the arithmetic.
    expect(screen.getByText(/saves ₹198/i)).toBeInTheDocument()
  })

  /**
   * The secondary price must never quote a cadence the server cannot sell — the
   * Subscribe button would then refuse the very thing the page just advertised.
   */
  it('does not advertise an interval that is not on sale', async () => {
    const monthlyOnly = PLANS_BOTH.map((p) =>
      p.id === 'free' ? p : { ...p, intervals: ['monthly'] },
    )
    vi.stubGlobal('fetch', stub(monthlyOnly))
    renderPage()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Premium' })).toBeInTheDocument())

    expect(screen.getByText('₹99')).toBeInTheDocument()
    expect(screen.queryByText(/or ₹990/i)).not.toBeInTheDocument()
  })

  it('keeps the free plan free on both intervals, and quotes no second price for it', async () => {
    const user = userEvent.setup()
    renderPage()
    // "Free" appears as both the plan name and its price, so scope to the heading.
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Free', level: 3 })).toBeInTheDocument(),
    )

    await user.click(screen.getByRole('radio', { name: /yearly/i }))

    expect(screen.getByRole('heading', { name: 'Free', level: 3 })).toBeInTheDocument()
    // A free plan has no alternative cadence — "or ₹0 / month" would be nonsense.
    expect(screen.queryByText(/or ₹0/i)).not.toBeInTheDocument()
  })
})

/**
 * 🔴 The failure seen in practice: only monthly on the public page.
 *
 * The toggle is driven entirely by `plan.intervals` from the server. An older server
 * build does not send that field at all, and a plan whose yearly `plan_…` id is not
 * configured sends only `['monthly']`. In both cases yearly disappears with no error on
 * screen, in the console, or in the network tab — it looks exactly like a frontend bug.
 */
describe('pricing page — when the server does not offer yearly', () => {
  it('hides the toggle when only monthly is on sale', async () => {
    const monthlyOnly = PLANS_BOTH.map((p) =>
      p.id === 'free' ? p : { ...p, intervals: ['monthly'] },
    )
    vi.stubGlobal('fetch', stub(monthlyOnly))
    renderPage()
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Premium' })).toBeInTheDocument())

    // Deliberate: a toggle that switches between a real price and a blank card is worse
    // than no toggle.
    expect(screen.queryByRole('radio', { name: /yearly/i })).not.toBeInTheDocument()
    expect(screen.getByText('₹99')).toBeInTheDocument()
  })

  it('survives an OLD server response that has no intervals field at all', async () => {
    const legacy = PLANS_BOTH.map(({ intervals, pricing, ...rest }) => rest)
    vi.stubGlobal('fetch', stub(legacy))
    renderPage()

    // Must still render prices rather than crashing or printing "undefined" — this is
    // what a browser hitting a not-yet-deployed server sees.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Premium' })).toBeInTheDocument())
    expect(screen.getByText('₹99')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /yearly/i })).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/undefined|NaN/)
  })
})

/**
 * Business (Teams) — decided 2026-12-28: India only, Teams "+ GST" while the
 * personal prices include GST, the button is the free trial, and a custom plan goes
 * through "Talk to sales". Every number comes from `teams/pricing`.
 */
const TEAM_PRICES = {
  minSeats: 3,
  maxSeats: 1000,
  trial: { days: 14, maxSeats: 5, cardRequired: false },
  regions: {
    IN: { currency: 'INR', perSeatMonth: { year: 4900, month: 5900 }, taxNote: '+ GST 18%' },
    DEFAULT: { currency: 'USD', perSeatMonth: { year: 149, month: 179 }, taxNote: null },
  },
  indiaOnSale: false,
}

const routed = () =>
  vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const body = url.includes('teams/pricing')
      ? TEAM_PRICES
      : url.includes('teams/sales')
        ? { success: true, echo: init?.body }
        : { plans: PLANS_BOTH, launchPromo: false, checkoutEnabled: true }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <PricingPage />
    </MemoryRouter>,
  )

describe('pricing page — Teams hidden while it is a private preview (2026-12-28)', () => {
  it('shows no Personal / Business switch, and ?for=business still shows the personal plans', async () => {
    vi.stubGlobal('fetch', routed())
    renderAt('/pricing?for=business')
    expect(await screen.findByRole('heading', { name: 'Premium' })).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'Business' })).toBeNull()
    expect(screen.queryByText('Teams')).toBeNull()
  })
})

describe('pricing page — business (only when VITE_TEAMS_PUBLIC=true)', () => {
  const flags = env as { teamsPublic: boolean }
  beforeEach(() => { flags.teamsPublic = true })
  afterEach(() => { flags.teamsPublic = false })

  it('switches to Business and shows Teams from the server price list, + GST', async () => {
    vi.stubGlobal('fetch', routed())
    renderAt('/pricing')
    await userEvent.click(screen.getByRole('radio', { name: 'Business' }))
    expect(await screen.findByText('Teams')).toBeTruthy()
    // Monthly by default: ₹59 / person / month + GST
    expect(await screen.findByText('₹59')).toBeTruthy()
    expect(screen.getAllByText(/\+ GST 18%/).length).toBeGreaterThan(0)
    expect(screen.getByText(/exclude GST/)).toBeTruthy()
  })

  it('?for=business opens straight on Business, and yearly is ₹49', async () => {
    vi.stubGlobal('fetch', routed())
    renderAt('/pricing?for=business')
    await screen.findByText('Teams')
    await userEvent.click(screen.getByRole('radio', { name: /Yearly/ }))
    expect(await screen.findByText('₹49')).toBeTruthy()
    // Calculator: 5 people × ₹49 × 12 = ₹2,940 a year
    expect(screen.getByText('₹2,940')).toBeTruthy()
  })

  it('never goes below the minimum seats', async () => {
    vi.stubGlobal('fetch', routed())
    renderAt('/pricing?for=business')
    await screen.findByText('₹59')
    const fewer = screen.getByRole('button', { name: 'Fewer people' })
    await userEvent.click(fewer)
    await userEvent.click(fewer)
    await userEvent.click(fewer)
    expect((screen.getByLabelText('People') as HTMLInputElement).value).toBe('3')
  })

  it('the button is the free trial, and says paid plans open soon while India is not on sale', async () => {
    vi.stubGlobal('fetch', routed())
    renderAt('/pricing?for=business')
    expect(await screen.findByRole('button', { name: /Start free trial/ })).toBeTruthy()
    expect(await screen.findByText(/no card needed\. Paid plans open soon/)).toBeTruthy()
  })

  it('personal view says the prices include GST', async () => {
    vi.stubGlobal('fetch', routed())
    renderAt('/pricing')
    expect(await screen.findByText(/Personal and Family prices include GST/)).toBeTruthy()
  })

  it('Talk to sales sends the form to teams/sales', async () => {
    const fetchMock = routed()
    vi.stubGlobal('fetch', fetchMock)
    renderAt('/pricing?for=business')
    await userEvent.click(await screen.findByRole('button', { name: 'Talk to sales' }))
    await userEvent.type(screen.getByLabelText(/Your name/), 'Ravi')
    await userEvent.type(screen.getByLabelText(/Work email/), 'ravi@firm.example')
    await userEvent.type(screen.getByLabelText(/Company/), 'Ravi & Co')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText(/we have your details/)).toBeTruthy()
    const call = fetchMock.mock.calls.find(([url]) => String(url).includes('teams/sales'))
    const sent = JSON.parse(String(call?.[1]?.body))
    expect(sent).toMatchObject({ name: 'Ravi', email: 'ravi@firm.example', company: 'Ravi & Co', country: 'IN', seats: 5 })
  })
})
