import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, ArrowUpRight, CreditCard, Receipt, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'

import { ApiError } from '@/lib/api/client'
import {
  billingApi,
  type BillingInterval,
  type Plan,
  type SubscriptionSummary,
} from '@/lib/api/endpoints'
import { startSubscription, formatPaise } from '@/lib/billing/razorpay'
import { useSessionStore } from '@/stores/session'
import { env } from '@/config/env'
import { Badge, Card, CardBody, CardHeader, Separator, Skeleton } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'
import { formatDate } from '@/lib/utils'

/**
 * Plan and billing.
 *
 * ── what this screen is careful about ───────────────────────────
 *
 * It never states the plan from `profile.plan.tier`. That field is what somebody
 * BOUGHT; the server resolves what they are still ENTITLED to (a cancelled plan runs to
 * the end of its period, a lapsed one drops to free), and `billing/subscription` returns
 * both. Reading the raw tier here would show "Premium" to an account that expired in
 * March.
 *
 * ── the three states that are easy to conflate ──────────────────
 *
 *   active, renewing            → offer cancel
 *   active, cancelled, running  → say the DATE it stops, offer nothing
 *   payment failing (past_due)  → say so, and say access continues meanwhile
 *
 * Collapsing any two of these produces a screen that either alarms somebody whose
 * subscription is fine, or reassures somebody whose card is about to fail.
 */

const STATUS_LABEL: Record<
  SubscriptionSummary['status'],
  { label: string; tone: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' }
> = {
  created: { label: 'Awaiting payment', tone: 'neutral' },
  authenticated: { label: 'Starting', tone: 'brand' },
  active: { label: 'Active', tone: 'success' },
  pending: { label: 'Payment retrying', tone: 'warning' },
  halted: { label: 'Payment failed', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  completed: { label: 'Completed', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'neutral' },
}

const TIER_NAME: Record<string, string> = {
  free: 'Free',
  premium: 'Premium',
  family: 'Family',
}

export function BillingSettings() {
  const queryClient = useQueryClient()
  const profile = useSessionStore((state) => state.profile)
  const [interval, setInterval] = useState<BillingInterval>('monthly')
  const [busyPlan, setBusyPlan] = useState<string | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)

  const state = useQuery({ queryKey: ['billing', 'subscription'], queryFn: billingApi.subscription })
  const catalogue = useQuery({ queryKey: ['billing', 'plans'], queryFn: billingApi.plans })
  const payments = useQuery({ queryKey: ['billing', 'payments'], queryFn: billingApi.payments })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['billing'] })
  }

  const cancel = useMutation({
    mutationFn: billingApi.cancel,
    onSuccess: (result) => {
      setConfirmCancel(false)
      refresh()
      toast.success(
        result.endsAt
          ? `Cancelled. You keep your plan until ${formatDate(result.endsAt)}.`
          : 'Your subscription has been cancelled.',
      )
    },
    onError: (error) =>
      toast.error(error instanceof ApiError ? error.message : 'Could not cancel that.'),
  })

  const subscribe = async (plan: Plan) => {
    if (!profile) return
    setBusyPlan(plan.id)
    try {
      const outcome = await startSubscription({
        tier: plan.id as 'premium' | 'family',
        interval,
        email: profile.email,
        name: profile.name || undefined,
      })
      if (outcome.status === 'success') {
        refresh()
        toast.success(`You are on ${plan.name}. Thank you.`)
      } else if (outcome.status === 'failed') {
        toast.error(outcome.message)
      }
      // 'dismissed' means they changed their mind. Silence is the right response.
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not start checkout.')
    } finally {
      setBusyPlan(null)
    }
  }

  if (state.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    )
  }

  const plan = state.data?.plan
  const subscription = state.data?.subscription ?? null
  const checkoutEnabled = state.data?.checkoutEnabled ?? false
  // The tier the SERVER is applying, not the one stored on the profile.
  const effectiveTier = state.data?.entitlements.effectiveTier ?? 'free'
  const paidLive = state.data?.entitlements.paidLive ?? false
  const isComped = plan?.provider === 'manual'

  const sellable = (catalogue.data?.plans ?? []).filter((p) => p.id !== 'free' && p.available)
  // 🔴 "Is this subscription in force?" is the SERVER's answer (`current`, decided by date).
  // This screen used to decide from `status`, and Razorpay leaves a never-renewed
  // subscription `active` — so a lapsed customer saw "Cancel", a past "Renews on" date,
  // and no plans to buy. Never re-derive it here from status.
  const isCurrent = subscription?.current === true
  const lapsed = !!subscription && !isCurrent
  const showUpgrade = checkoutEnabled
    && sellable.length > 0
    && !isComped
    && (!subscription || lapsed || subscription.cancelAtPeriodEnd)

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Your plan"
          description={
            paidLive
              ? 'What you are subscribed to and when it renews.'
              : 'Everything is currently unlocked for every account — nothing is being charged.'
          }
        />
        <CardBody className="space-y-4 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-raised p-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-body font-medium text-fg">
                  {TIER_NAME[effectiveTier] ?? effectiveTier}
                </span>
                {!paidLive && (
                  <Badge tone="accent" icon={<Sparkles className="size-3" />}>
                    All features unlocked
                  </Badge>
                )}
                {isComped && <Badge tone="brand">Granted by {env.brandName}</Badge>}
                {subscription && paidLive && (lapsed ? (
                  <Badge tone="neutral">Ended</Badge>
                ) : (
                  <Badge tone={STATUS_LABEL[subscription.status].tone}>
                    {STATUS_LABEL[subscription.status].label}
                  </Badge>
                ))}
              </div>

              <p className="text-secondary text-muted">
                {!paidLive
                  ? 'Unlimited items, built-in authenticator, health reports and breach checking — no card, no trial clock.'
                  : subscription && lapsed
                    ? `Your ${TIER_NAME[subscription.tier]} plan ended${
                        subscription.currentPeriodEnd ? ` on ${formatDate(subscription.currentPeriodEnd)}` : ''
                      }. Your items and files are safe — choose a plan below to renew.`
                  : subscription?.cancelAtPeriodEnd || subscription?.status === 'cancelled'
                    ? `Cancelled. You keep ${TIER_NAME[subscription.tier]} until ${
                        subscription.currentPeriodEnd
                          ? formatDate(subscription.currentPeriodEnd)
                          : 'the end of the period you have paid for'
                      }.`
                    : subscription && ['pending', 'halted'].includes(subscription.status)
                      ? 'A payment did not go through. Your plan keeps working while it is retried — check the card or mandate on your bank’s side.'
                      : subscription?.currentPeriodEnd
                        ? `Renews on ${formatDate(subscription.currentPeriodEnd)} · ${formatPaise(
                            subscription.amountPaise,
                          )} / ${subscription.interval === 'yearly' ? 'year' : 'month'}`
                        : effectiveTier === 'free'
                          ? 'Unlimited items, built-in authenticator, health reports and breach checking.'
                          : 'Active.'}
              </p>

              {isComped && (
                <p className="text-caption text-subtle">
                  This plan was granted directly rather than purchased, so there is nothing
                  to cancel or renew.
                </p>
              )}
            </div>

            {profile && (
              <span className="text-caption text-subtle">
                Member since {formatDate(profile.createdAt)}
              </span>
            )}
          </div>

          {subscription
            && paidLive
            && !isComped
            && !subscription.cancelAtPeriodEnd
            && isCurrent && (
              <>
                <Separator />
                {!confirmCancel ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-secondary text-muted">
                      Cancelling stops the next renewal. You keep everything you have paid
                      for until{' '}
                      {subscription.currentPeriodEnd
                        ? formatDate(subscription.currentPeriodEnd)
                        : 'the end of this period'}
                      .
                    </p>
                    <Button variant="secondary" onClick={() => setConfirmCancel(true)}>
                      Cancel subscription
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-warning/25 bg-warning-soft p-4">
                    <div className="flex gap-3">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                      <div className="space-y-1 text-secondary leading-relaxed text-muted">
                        <p className="text-fg">
                          Cancel {TIER_NAME[subscription.tier]}?
                        </p>
                        <p>
                          Nothing in your vault is deleted. File attachments, emergency
                          contacts and shared collections stay where they are — you simply
                          cannot add more once the plan ends. Export stays free, always.
                        </p>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => setConfirmCancel(false)}
                        disabled={cancel.isPending}
                      >
                        Keep it
                      </Button>
                      <Button
                        variant="danger"
                        loading={cancel.isPending}
                        onClick={() => cancel.mutate()}
                      >
                        Cancel at period end
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
        </CardBody>
      </Card>

      {showUpgrade && (
        <Card>
          <CardHeader
            title="Upgrade"
            description="Adds storage, emergency access and sharing. Everything you already use stays free."
          />
          <CardBody className="space-y-4 pt-4">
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
                  className={
                    interval === option
                      ? 'rounded-full bg-brand px-4 py-1.5 text-secondary font-medium text-brand-fg'
                      : 'rounded-full px-4 py-1.5 text-secondary font-medium text-muted hover:text-fg'
                  }
                >
                  {option === 'monthly' ? 'Monthly' : 'Yearly'}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {sellable.map((item) => {
                const price = item.pricing?.[interval]?.priceInr ?? item.priceInr
                const offered = item.intervals.includes(interval)
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 rounded-xl border border-border bg-raised p-4"
                  >
                    <div>
                      <p className="text-body font-medium text-fg">{item.name}</p>
                      <p className="text-secondary text-muted">{item.tagline}</p>
                    </div>
                    <p className="text-lg font-semibold text-fg">
                      ₹{price}
                      <span className="text-caption font-normal text-subtle">
                        {' '}
                        / {interval === 'yearly' ? 'year' : 'month'}
                      </span>
                    </p>
                    <Button
                      fullWidth
                      size="sm"
                      // A plan can be sold monthly but not yearly, or the other way
                      // round — offering a button for a cadence with no Razorpay plan
                      // behind it produces a 409 the customer cannot interpret.
                      disabled={!offered || busyPlan !== null}
                      loading={busyPlan === item.id}
                      onClick={() => subscribe(item)}
                      icon={<CreditCard className="size-4" />}
                    >
                      {offered ? `Subscribe · ${item.name}` : 'Not sold yearly'}
                    </Button>
                  </div>
                )
              })}
            </div>

            <p className="text-caption text-subtle">
              Payments are handled by Razorpay. We never see or store your card details.{' '}
              <Link to="/refund" className="underline hover:text-fg">
                Refund policy
              </Link>
              .
            </p>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Payment history"
          description="Every charge on this account."
        />
        <CardBody className="pt-4">
          {payments.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : !payments.data?.payments.length ? (
            <p className="text-secondary text-muted">
              No payments yet.
              {!paidLive && ' Nothing is being charged while everything is unlocked.'}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {payments.data.payments.map((payment) => (
                <li key={payment.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Receipt className="size-4 shrink-0 text-subtle" />
                  <div className="min-w-0 flex-1">
                    <p className="text-secondary text-fg">
                      {formatPaise(payment.amountPaise)}
                      {payment.tier && ` · ${TIER_NAME[payment.tier]}`}
                      {payment.interval && ` · ${payment.interval}`}
                    </p>
                    <p className="text-caption text-subtle">
                      {formatDate(payment.paidAt)}
                      {payment.method && ` · ${payment.method}`}
                      {' · '}
                      {payment.reference}
                    </p>
                  </div>
                  <Badge
                    tone={
                      payment.status === 'captured'
                        ? 'success'
                        : payment.status === 'refunded'
                          ? 'neutral'
                          : 'danger'
                    }
                  >
                    {payment.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <p className="text-caption text-subtle">
        Questions about a charge?{' '}
        <Link to="/vault/settings/support" className="underline hover:text-fg">
          Write to us
        </Link>{' '}
        or see the{' '}
        <Link to="/pricing" className="inline-flex items-center gap-0.5 underline hover:text-fg">
          plan comparison <ArrowUpRight className="size-3" />
        </Link>
        .
      </p>
    </div>
  )
}
