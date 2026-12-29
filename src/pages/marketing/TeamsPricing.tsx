import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Building2, Check, Minus, Plus, Users } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Badge, Card, Spinner } from '@/components/ui/surface'
import { Dialog } from '@/components/ui/overlay'
import { Field, Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/controls'
import { ApiError } from '@/lib/api/client'
import { teamsPublicApi, type BillingInterval, type TeamPriceList } from '@/lib/api/endpoints'
import { useSessionStore } from '@/stores/session'
import { formatInr } from '@/lib/utils'

/**
 * The Business side of /pricing (decided 2026-12-28):
 *   - India only for now; Teams prices are shown "+ GST" (businesses claim it back),
 *     unlike the personal plans, whose prices include GST.
 *   - Every number comes from the server (`teams/pricing`) — the one price table lives in
 *     team-pricing.service.js. This page only multiplies.
 *   - The button is the free TRIAL, which needs no payment, so Teams can start before the
 *     seller can issue GST invoices (`indiaOnSale`).
 *   - A custom plan goes through "Talk to sales".
 */

const TEAM_HIGHLIGHTS = [
  'Shared folders — give each person only the folders they need',
  'View-only or can-edit, per person, per folder',
  'Activity log: who added, changed, removed or copied what',
  'Remove a staff member in one step — their folders are re-locked',
  'Admins and members; each person keeps a private vault the team cannot see',
  'Everything in Free for every member',
]

const CUSTOM_HIGHLIGHTS = [
  'Pricing for larger firms and longer terms',
  'Help moving your logins in from Excel or another manager',
  'Invoicing and onboarding for your team',
]

const COUNTRIES = [
  { value: 'IN', label: 'India' },
  { value: 'US', label: 'United States' },
  { value: 'GB', label: 'United Kingdom' },
  { value: 'AE', label: 'United Arab Emirates' },
  { value: 'SG', label: 'Singapore' },
  { value: 'AU', label: 'Australia' },
  { value: 'CA', label: 'Canada' },
]

const rupees = (paise: number) => formatInr(Math.round(paise) / 100)

export function TeamsPricing({ interval }: { interval: BillingInterval }) {
  const navigate = useNavigate()
  const signedIn = useSessionStore((state) => state.status) !== 'signedOut'
  const [list, setList] = useState<TeamPriceList | null>(null)
  const [failed, setFailed] = useState(false)
  const [seats, setSeats] = useState(5)
  const [salesOpen, setSalesOpen] = useState(false)

  useEffect(() => {
    teamsPublicApi.pricing().then(setList).catch(() => setFailed(true))
  }, [])

  const startTrial = () => {
    if (signedIn) navigate('/vault/team')
    else navigate(`/signup?next=${encodeURIComponent('/vault/team')}`)
  }

  const india = list?.regions.IN
  const minSeats = list?.minSeats ?? 3
  const maxSeats = list?.maxSeats ?? 1000
  const yearly = interval === 'yearly'
  const perSeatMonth = india ? india.perSeatMonth[yearly ? 'year' : 'month'] : 0
  const total = perSeatMonth * seats * (yearly ? 12 : 1)
  const setSeatCount = (value: number) => setSeats(Math.min(maxSeats, Math.max(minSeats, Math.round(value) || minSeats)))

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="flex flex-col border-brand/40 p-6 shadow-lg shadow-brand/5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-semibold text-fg">
                <Users className="size-5 text-brand" /> Teams
              </h3>
              <p className="mt-1 text-body text-muted">For offices and firms of 3 or more.</p>
            </div>
            {list && <Badge tone="accent">{list.trial.days}-day free trial</Badge>}
          </div>

          {!list && !failed && <div className="mt-6"><Spinner label="Loading prices…" /></div>}
          {failed && (
            <p className="mt-6 text-body text-muted">
              Prices could not be loaded just now. You can still start a free trial or talk to us.
            </p>
          )}

          {india && (
            <>
              <div className="mt-6 flex items-baseline gap-1.5">
                <span className="text-3xl font-semibold tracking-tight text-fg">{rupees(perSeatMonth)}</span>
                <span className="text-sm text-subtle">/ person / month {india.taxNote}</span>
              </div>
              <p className="mt-1 text-caption text-muted">
                {yearly
                  ? `Billed yearly. Or ${rupees(india.perSeatMonth.month)} billed monthly.`
                  : `Billed monthly. Or ${rupees(india.perSeatMonth.year)} a month billed yearly.`}
              </p>

              {/* Seat calculator — arithmetic only; the price comes from the server. */}
              <div className="mt-5 rounded-xl border border-border bg-sunken p-4">
                <div className="flex items-center justify-between gap-4">
                  <label htmlFor="team-seats" className="text-secondary font-medium text-fg">People</label>
                  <div className="flex items-center gap-2">
                    <Button size="icon" variant="secondary" aria-label="Fewer people" onClick={() => setSeatCount(seats - 1)} disabled={seats <= minSeats}>
                      <Minus className="size-4" />
                    </Button>
                    <Input
                      id="team-seats"
                      type="number"
                      inputMode="numeric"
                      min={minSeats}
                      max={maxSeats}
                      value={seats}
                      onChange={(event) => setSeatCount(Number(event.target.value))}
                      className="w-20 text-center"
                    />
                    <Button size="icon" variant="secondary" aria-label="More people" onClick={() => setSeatCount(seats + 1)} disabled={seats >= maxSeats}>
                      <Plus className="size-4" />
                    </Button>
                  </div>
                </div>
                <p className="mt-3 text-body text-fg">
                  <span className="font-semibold">{rupees(total)}</span>{' '}
                  <span className="text-muted">{yearly ? 'a year' : 'a month'} {india.taxNote}</span>
                </p>
                <p className="mt-1 text-caption text-muted">Minimum {minSeats} people.</p>
              </div>
            </>
          )}

          <ul className="mt-6 flex-1 space-y-2.5">
            {TEAM_HIGHLIGHTS.map((item) => (
              <li key={item} className="flex gap-2.5 text-secondary leading-relaxed text-muted">
                <Check className="mt-0.5 size-4 shrink-0 text-success" />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-6 space-y-2">
            <Button fullWidth onClick={startTrial} icon={<ArrowRight className="size-4" />}>
              Start free trial
            </Button>
            {list && (
              <p className="text-center text-caption text-muted">
                {list.trial.days} days, up to {list.trial.maxSeats} people, no card needed.
                {!list.indiaOnSale && ' Paid plans open soon.'}
              </p>
            )}
          </div>
        </Card>

        <Card className="flex flex-col p-6">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-semibold text-fg">
              <Building2 className="size-5 text-brand" /> Custom
            </h3>
            <p className="mt-1 text-body text-muted">For larger teams, or anything the standard plan does not cover.</p>
          </div>
          <div className="mt-6 text-3xl font-semibold tracking-tight text-fg">Let’s talk</div>
          <p className="mt-1 text-caption text-muted">A price agreed for your firm.</p>
          <ul className="mt-6 flex-1 space-y-2.5">
            {CUSTOM_HIGHLIGHTS.map((item) => (
              <li key={item} className="flex gap-2.5 text-secondary leading-relaxed text-muted">
                <Check className="mt-0.5 size-4 shrink-0 text-success" />
                {item}
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <Button fullWidth variant="secondary" onClick={() => setSalesOpen(true)}>
              Talk to sales
            </Button>
          </div>
        </Card>
      </div>

      <SalesDialog open={salesOpen} onOpenChange={setSalesOpen} defaultSeats={seats} />
    </>
  )
}

function SalesDialog({ open, onOpenChange, defaultSeats }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultSeats: number
}) {
  const [form, setForm] = useState({ name: '', email: '', company: '', phone: '', country: 'IN', seats: String(defaultSeats), message: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    if (open) {
      setSent(false)
      setError(null)
      setForm((current) => ({ ...current, seats: String(defaultSeats) }))
    }
  }, [open, defaultSeats])

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }))

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await teamsPublicApi.contactSales({
        name: form.name.trim(),
        email: form.email.trim(),
        company: form.company.trim(),
        country: form.country,
        seats: Number(form.seats),
        phone: form.phone.trim() || undefined,
        message: form.message.trim() || undefined,
      })
      setSent(true)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Talk to sales"
      description={sent ? undefined : 'Tell us about your team. We reply by email, usually within a working day.'}
    >
      {sent ? (
        <div className="space-y-4">
          <p className="text-body text-fg">Thank you — we have your details and will be in touch soon.</p>
          <Button fullWidth onClick={() => onOpenChange(false)}>Close</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Your name" htmlFor="sales-name" required>
            <Input id="sales-name" autoComplete="name" value={form.name} onChange={(e) => set('name')(e.target.value)} required maxLength={120} />
          </Field>
          <Field label="Work email" htmlFor="sales-email" required>
            <Input id="sales-email" type="email" autoComplete="email" value={form.email} onChange={(e) => set('email')(e.target.value)} required />
          </Field>
          <Field label="Company" htmlFor="sales-company" required>
            <Input id="sales-company" autoComplete="organization" value={form.company} onChange={(e) => set('company')(e.target.value)} required maxLength={120} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="People who need access" htmlFor="sales-seats" required>
              <Input id="sales-seats" type="number" min={1} value={form.seats} onChange={(e) => set('seats')(e.target.value)} required />
            </Field>
            <Field label="Phone (optional)" htmlFor="sales-phone">
              <Input id="sales-phone" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set('phone')(e.target.value)} maxLength={30} />
            </Field>
          </div>
          <Field label="Country">
            <Select label="Country" value={form.country} onValueChange={set('country')} options={COUNTRIES} className="w-full" />
          </Field>
          <Field label="Anything we should know? (optional)" htmlFor="sales-message">
            <Textarea id="sales-message" rows={3} value={form.message} onChange={(e) => set('message')(e.target.value)} maxLength={2000} />
          </Field>
          <p className="text-caption text-muted">Please don’t include any passwords here.</p>
          {error && <p role="alert" className="text-secondary text-danger">{error}</p>}
          <Button type="submit" fullWidth loading={busy} disabled={busy}>Send</Button>
        </form>
      )}
    </Dialog>
  )
}
