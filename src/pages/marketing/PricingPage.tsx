import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, Loader2, Minus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Badge, Card, Spinner } from '@/components/ui/surface'
import { billingApi, type BillingInterval, type Plan } from '@/lib/api/endpoints'
import { startSubscription } from '@/lib/billing/razorpay'
import { useSessionStore } from '@/stores/session'
import { env } from '@/config/env'
import { cn, formatInr } from '@/lib/utils'
import { MarketingLayout, Section, SectionHeading } from './MarketingLayout'
import { TeamsPricing } from './TeamsPricing'

/**
 * Pricing.
 *
 * Plans come from the API (`billing/plans`) rather than being hardcoded here, so the
 * catalogue has one source of truth and a plan can go on sale server-side — by creating
 * it in the Razorpay dashboard and restarting — with no frontend deploy.
 *
 * `available` is the server's answer to "can this be bought right now", and this page
 * must never second-guess it. A Subscribe button rendered on a plan the server will
 * refuse is a button that 409s, and the customer has no way to tell that from a bug.
 */

// Rendered if the API can't be reached, so the page is never blank. Deliberately only
// the free plan: if we cannot reach the server we cannot know what is on sale, and
// advertising a price we might not honour is worse than showing less.
const FALLBACK: Plan[] = [
  {
    id: 'free',
    name: 'Free',
    priceInr: 0,
    priceUsd: 0,
    pricing: null,
    tagline: 'Everything most people need, forever.',
    highlights: [
      'Unlimited passwords, passkeys, cards, notes and identities',
      'Web vault, browser extension and Android app',
      'Built-in authenticator for two-factor codes',
      'Vault health reports and breach checking',
      'Send a password by a link that deletes itself',
      'Import from 12+ apps, export any time',
      'Recovery Kit, new sign-in alerts and a security log',
    ],
    available: true,
    intervals: [],
  },
]

const priceFor = (plan: Plan, interval: BillingInterval): number => {
  if (!plan.pricing) return plan.priceInr
  return plan.pricing[interval]?.priceInr ?? plan.priceInr
}

/** What a yearly plan saves against paying monthly for twelve months. */
const yearlySaving = (plan: Plan): number => {
  if (!plan.pricing) return 0
  return plan.pricing.monthly.priceInr * 12 - plan.pricing.yearly.priceInr
}

type Audience = 'personal' | 'business'

/** What a firm asks before trying Teams. Every answer is true of the product today. */
const BUSINESS_FAQ = [
  {
    q: 'Can the firm see my personal vault?',
    a: 'No. Each person’s own vault stays private — admins, the owner and LisaVault cannot open it. Only the shared folders a person is given are visible to the team.',
  },
  {
    q: 'What happens when the trial ends?',
    a: 'Nothing you share is lost or locked. Everyone keeps opening and editing the folders they have; you only need a plan to invite more people or add folders.',
  },
  {
    q: 'What if a staff member leaves?',
    a: 'Remove them in one step. Every folder they could open is re-locked with a new key straight away, so they cannot read anything added or changed after they leave.',
  },
]

export default function PricingPage() {
  const navigate = useNavigate()
  // Personal | Business (2026-12-28). In the URL so "pricing for business" is a link.
  const [params, setParams] = useSearchParams()
  const audience: Audience = env.teamsPublic && params.get('for') === 'business' ? 'business' : 'personal'
  const setAudience = (next: Audience) => {
    const updated = new URLSearchParams(params)
    if (next === 'business') updated.set('for', 'business')
    else updated.delete('for')
    setParams(updated, { replace: true })
  }
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [interval, setInterval] = useState<BillingInterval>('monthly')
  const [busyPlan, setBusyPlan] = useState<string | null>(null)
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)

  const profile = useSessionStore((state) => state.profile)
  const signedIn = useSessionStore((state) => state.status) !== 'signedOut'

  useEffect(() => {
    billingApi
      .plans()
      .then((response) => setPlans(response.plans))
      .catch(() => setPlans(FALLBACK))
  }, [])

  // Only offer the toggle when something is actually sold on both cadences — a toggle
  // that switches between one real price and a blank card is worse than no toggle.
  // Business always has both cadences (Teams is priced monthly and yearly).
  const showIntervalToggle = useMemo(
    () => audience === 'business' || (plans ?? []).some((plan) => plan.intervals?.length > 1),
    [plans, audience],
  )

  const subscribe = async (plan: Plan) => {
    if (!signedIn || !profile) {
      /**
       * Carry the intent through sign-up.
       *
       * Straight to the in-app billing screen rather than back here: by the time they
       * return they have an account, and that screen can actually take the payment —
       * whereas landing back on the marketing page would ask them to click Subscribe a
       * second time. Losing somebody at the moment they have decided to pay is the
       * expensive kind of dead end.
       */
      navigate(`/signup?next=${encodeURIComponent('/vault/settings/billing')}`)
      return
    }

    setMessage(null)
    setBusyPlan(plan.id)
    try {
      const outcome = await startSubscription({
        tier: plan.id as 'premium' | 'family',
        interval,
        email: profile.email,
        name: profile.name || undefined,
      })

      if (outcome.status === 'success') {
        setMessage({ tone: 'success', text: `You are on ${plan.name}. Thank you.` })
        // Straight to the vault — the plan is live and there is nothing left to do here.
        navigate('/vault/settings/billing')
      } else if (outcome.status === 'failed') {
        setMessage({ tone: 'error', text: outcome.message })
      }
      // 'dismissed' is somebody changing their mind. Say nothing.
    } catch (error) {
      setMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Could not start checkout.',
      })
    } finally {
      setBusyPlan(null)
    }
  }

  return (
    <MarketingLayout>
      <div className="bg-aurora border-b border-border">
        <Section className="py-16 sm:py-20">
          <SectionHeading
            as="h1"
            centered
            eyebrow="Pricing"
            title={audience === 'business' ? 'One place for your firm’s logins' : 'Free, and not the kind that expires'}
            description={
              audience === 'business'
                ? 'Share client and office logins in folders, decide who can see and who can change each one, and see who did what — with every password encrypted on your team’s own devices.'
                : 'The authenticator, health reports and breach checking that Bitwarden and Zoho put behind a subscription are free here, permanently. The paid plans add storage, emergency access and sharing.'
            }
          />

          {env.teamsPublic && (
          <div className="mt-8 flex justify-center">
            <div role="radiogroup" aria-label="Plans for" className="inline-flex rounded-full border border-border bg-raised p-1">
              {(['personal', 'business'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={audience === option}
                  onClick={() => setAudience(option)}
                  className={cn(
                    'rounded-full px-5 py-1.5 text-secondary font-medium transition-colors',
                    audience === option ? 'bg-brand-solid text-brand-fg' : 'text-muted hover:text-fg',
                  )}
                >
                  {option === 'personal' ? 'Personal & family' : 'Business'}
                </button>
              ))}
            </div>
          </div>
          )}

          {showIntervalToggle && (
            <div className={cn('flex justify-center', env.teamsPublic ? 'mt-4' : 'mt-8')}>
              <div
                role="radiogroup"
                aria-label="Billing interval"
                className="inline-flex rounded-full border border-border bg-raised p-1"
              >
                {(['monthly', 'yearly'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={interval === option}
                    onClick={() => setInterval(option)}
                    className={cn(
                      'rounded-full px-4 py-1.5 text-secondary font-medium transition-colors',
                      interval === option
                        ? 'bg-brand text-brand-fg'
                        : 'text-muted hover:text-fg',
                    )}
                  >
                    {option === 'monthly' ? 'Monthly' : 'Yearly'}
                    {option === 'yearly' && audience === 'personal' && (
                      <span className="ml-1.5 text-caption opacity-80">2 months free</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </Section>
      </div>

      <Section>
        {message && (
          <div
            role="status"
            className={cn(
              'mb-6 rounded-xl border p-4 text-secondary',
              message.tone === 'error'
                ? 'border-danger/25 bg-danger-soft text-fg'
                : 'border-success/25 bg-success-soft text-fg',
            )}
          >
            {message.text}
          </div>
        )}

        {audience === 'business' ? (
          <TeamsPricing interval={interval} />
        ) : !plans ? (
          <Spinner label="Loading plans…" />
        ) : (
          <div className="grid gap-5 lg:grid-cols-3">
            {plans.map((plan) => {
              const price = priceFor(plan, interval)
              const isPaid = plan.id !== 'free'
              const saving = interval === 'yearly' ? yearlySaving(plan) : 0

              /**
               * What the same plan costs on the other cadence, shown underneath so both
               * numbers are on screen at once. Only when the server actually sells that
               * cadence — quoting a yearly price we cannot take payment for would be a
               * promise the Subscribe button then breaks.
               */
              const other: BillingInterval = interval === 'monthly' ? 'yearly' : 'monthly'
              const alternate =
                isPaid && plan.pricing && plan.intervals?.includes(other)
                  ? {
                      price: priceFor(plan, other),
                      unit: other === 'yearly' ? 'year' : 'month',
                      saving: other === 'yearly' ? yearlySaving(plan) : 0,
                    }
                  : null

              return (
                <Card
                  key={plan.id}
                  className={cn(
                    'flex flex-col p-6',
                    // One recommended plan, not every paid card lit up — when everything is
                    // emphasised nothing is.
                    plan.id === 'premium' && plan.available && 'border-brand/50 shadow-lg shadow-brand/5',
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-semibold text-fg">{plan.name}</h3>
                      <p className="mt-1 text-body text-muted">{plan.tagline}</p>
                    </div>
                    {!plan.available ? (
                      <Badge>Coming later</Badge>
                    ) : plan.id === 'premium' ? (
                      <span className="shrink-0 rounded border border-brand/40 px-2 py-0.5 font-mono text-caption tracking-wide text-brand uppercase">
                        Recommended
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-6 flex items-baseline gap-1.5">
                    <span className="text-3xl font-semibold tracking-tight text-fg">
                      {formatInr(price)}
                    </span>
                    {isPaid && price > 0 && (
                      <span className="text-sm text-subtle">
                        / {interval === 'yearly' ? 'year' : 'month'}
                      </span>
                    )}
                  </div>
                  {/*
                    The price for the OTHER interval, always visible.

                    The toggle alone was not enough: it defaults to monthly, so a visitor
                    who never notices it never learns that yearly exists or that it is two
                    months cheaper. Pricing a product people are deciding whether to trust
                    is the wrong place to hide the better offer behind an interaction.
                  */}
                  {alternate && (
                    <p className="mt-1 text-caption text-muted">
                      or {formatInr(alternate.price)} / {alternate.unit}
                      {alternate.saving > 0 && (
                        <span className="text-success"> · save {formatInr(alternate.saving)}</span>
                      )}
                    </p>
                  )}
                  {saving > 0 && (
                    <p className="mt-1 text-caption text-success">
                      Saves {formatInr(saving)} — two months free
                    </p>
                  )}

                  <ul className="mt-6 flex-1 space-y-2.5">
                    {plan.highlights.map((highlight) => (
                      <li
                        key={highlight}
                        className="flex gap-2.5 text-secondary leading-relaxed text-muted"
                      >
                        <Check className="mt-0.5 size-4 shrink-0 text-success" />
                        {highlight}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-6">
                    {!isPaid ? (
                      <Link to="/signup">
                        <Button fullWidth icon={<ArrowRight className="size-4" />}>
                          Get started
                        </Button>
                      </Link>
                    ) : plan.available ? (
                      <Button
                        fullWidth
                        loading={busyPlan === plan.id}
                        disabled={busyPlan !== null}
                        onClick={() => subscribe(plan)}
                        icon={
                          busyPlan === plan.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <ArrowRight className="size-4" />
                          )
                        }
                      >
                        {signedIn ? `Subscribe to ${plan.name}` : 'Create an account'}
                      </Button>
                    ) : (
                      <Button fullWidth variant="secondary" disabled>
                        Not available yet
                      </Button>
                    )}
                  </div>
                </Card>
              )
            })}
          </div>
        )}

        {audience === 'business' && (
          <Card className="mt-10 p-6 sm:p-8">
            <div className="grid gap-6 md:grid-cols-3">
              {BUSINESS_FAQ.map((item) => (
                <div key={item.q}>
                  <h3 className="text-body font-semibold text-fg">{item.q}</h3>
                  <p className="mt-2 text-secondary leading-relaxed text-muted">{item.a}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {audience === 'personal' && plans && <ComparePlans />}

        {/* The question everyone is actually asking. */}
        {audience === 'personal' && (
        <Card className="mt-10 p-6 sm:p-8">
          <h3 className="text-lg font-semibold text-fg">
            "If it's free, how do you make money?"
          </h3>
          <div className="mt-3 max-w-3xl space-y-3 text-body leading-relaxed text-muted">
            <p>
              From the paid tiers above — file attachments, emergency access and family
              sharing. Those are additions, not things we intend to take away from the
              free plan later.
            </p>
            <p>
              What we will never do is the obvious alternative:{' '}
              <span className="font-medium text-fg">
                we cannot sell or analyse your data, because we cannot read it
              </span>
              . That is not a policy we could quietly change in a terms-of-service
              update — your vault is encrypted with a key we never receive. There is no
              advertising business hiding behind this product, because the architecture
              forecloses one.
            </p>
            <p className="text-secondary text-subtle">
              And if we ever disappoint you, export is one click and the format is
              standard. Export stays free on every plan, including after a subscription
              ends. We would rather earn the subscription than trap you.
            </p>
          </div>
        </Card>
        )}

        <div className="mt-10 space-y-2 text-center">
          <p className="text-body text-subtle">
            Prices in Indian rupees, billed through Razorpay.{' '}
            {audience === 'business'
              ? 'Teams prices are per person and exclude GST (18%), which is added at checkout.'
              : 'Personal and Family prices include GST.'}{' '}
            {env.brandName} is available in India first; other countries follow.
          </p>
          <p className="text-secondary text-subtle">
            Cancel any time — you keep the plan until the period you have paid for ends.
            See our <Link to="/refund" className="underline hover:text-fg">refund policy</Link>.
          </p>
        </div>
      </Section>
    </MarketingLayout>
  )
}

type Cell = boolean | string

/**
 * Plan comparison. 🔴 Facts, not marketing: every value here must match the limits in
 * the server's services/entitlements.service.js (storage, emergency contacts, family size).
 * The security rows are identical on every plan on purpose — protection is never upsold.
 */
const COMPARE: { group: string; note?: string; rows: { label: string; cells: [Cell, Cell, Cell] }[] }[] = [
  {
    group: 'Security',
    note: 'Identical on every plan',
    rows: [
      { label: 'End-to-end encryption (AES-256-GCM, Argon2id)', cells: [true, true, true] },
      { label: 'Recovery Kit if you forget your master password', cells: [true, true, true] },
      { label: 'Vault health reports and breach checking', cells: [true, true, true] },
      { label: 'New sign-in alerts and security log', cells: [true, true, true] },
    ],
  },
  {
    group: 'Everyday use',
    rows: [
      { label: 'Passwords, cards, notes and identities', cells: ['Unlimited', 'Unlimited', 'Unlimited'] },
      { label: 'Passkeys', cells: [true, true, true] },
      { label: 'Authenticator for two-factor codes', cells: [true, true, true] },
      { label: 'Web vault, browser extension and Android app', cells: [true, true, true] },
      { label: 'Send a password by a self-deleting link', cells: [true, true, true] },
      { label: 'Import and export', cells: [true, true, true] },
    ],
  },
  {
    group: 'Extras',
    rows: [
      { label: 'Encrypted file storage', cells: [false, '1 GB', '1 GB per person'] },
      { label: 'Emergency access', cells: [false, 'Up to 5 contacts', 'Up to 5 contacts'] },
      { label: 'Shared folders', cells: [false, false, true] },
      { label: 'People', cells: ['1', '1', 'Up to 6'] },
      { label: 'Support', cells: ['Email', 'Priority', 'Priority'] },
    ],
  },
]

function ComparePlans() {
  const cell = (value: Cell) => {
    if (value === true) return <Check className="mx-auto size-4 text-success" aria-label="Included" />
    if (value === false) return <Minus className="mx-auto size-4 text-subtle" aria-label="Not included" />
    return <span className="text-secondary text-fg">{value}</span>
  }

  return (
    <div className="mt-16">
      <h2 className="text-2xl font-semibold tracking-tight text-fg">Compare plans</h2>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-2xl border-collapse text-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="py-3 pr-4 text-left font-medium text-muted">
                <span className="sr-only">Feature</span>
              </th>
              {['Free', 'Premium', 'Family'].map((name) => (
                <th
                  key={name}
                  className={cn('w-40 px-4 py-3 text-center font-semibold', name === 'Premium' ? 'text-brand' : 'text-fg')}
                >
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          {COMPARE.map((section) => (
            <tbody key={section.group}>
              <tr>
                <th colSpan={4} className="pt-7 pb-2 text-left">
                  <span className="font-mono text-caption tracking-wide text-subtle uppercase">{section.group}</span>
                  {section.note && <span className="ml-3 text-caption font-normal text-subtle">{section.note}</span>}
                </th>
              </tr>
              {section.rows.map((row) => (
                <tr key={row.label} className="border-b border-border/60">
                  <td className="py-3 pr-4 text-fg">{row.label}</td>
                  {row.cells.map((value, index) => (
                    <td key={index} className={cn('px-4 py-3 text-center', index === 1 && 'bg-brand-soft/25')}>
                      {cell(value)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  )
}
