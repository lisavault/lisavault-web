import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Lock, Sparkles } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Badge, Skeleton } from '@/components/ui/surface'
import { useEntitlements } from '@/hooks/use-entitlements'
import type { FeatureKey } from '@/lib/api/endpoints'

/**
 * The one paywall component.
 *
 * Every gated surface goes through this, so that switching gating on is a server-side
 * env change rather than an audit of a dozen screens that each invented their own
 * upsell. It also means the paywall looks and behaves the same everywhere, which is the
 * difference between a product and a collection of features.
 *
 * Three states, and the middle one is the one people get wrong:
 *
 *   loading      a SKELETON, never a paywall. Flashing "upgrade to Premium" at somebody
 *                who is already paying, for the half second before their entitlements
 *                arrive, is a small betrayal and they will screenshot it.
 *   entitled     the children, with no wrapper and no cost
 *   not entitled the upsell
 */

const FEATURE_COPY: Record<string, { title: string; body: string; plan: string }> = {
  file_attachments: {
    title: 'File attachments',
    body: 'Attach files to any vault item — encrypted on your device before they are '
      + 'uploaded, exactly like everything else here. 1 GB of storage, 25 MB per file.',
    plan: 'Premium',
  },
  emergency_access: {
    title: 'Emergency access',
    body: 'Give someone you trust a way into your vault if you cannot get to it — after '
      + 'a waiting period you set, during which you can refuse.',
    plan: 'Premium',
  },
  sharing: {
    title: 'Shared collections',
    body: 'Share a set of items with up to five other people. Each collection has its own '
      + 'key, so sharing one never exposes the rest of your vault.',
    plan: 'Family',
  },
  priority_support: {
    title: 'Priority support',
    body: 'Your messages go to the front of the queue.',
    plan: 'Premium',
  },
}

export function UpgradeGate({
  feature,
  children,
  /** Rendered instead of the full card where space is tight (a row, a toolbar). */
  compact = false,
  /** Shown in place of the default skeleton while entitlements load. */
  fallback,
  className,
}: {
  feature: FeatureKey
  children: ReactNode
  compact?: boolean
  fallback?: ReactNode
  className?: string
}) {
  const { has, isResolved, entitlements } = useEntitlements()

  if (!isResolved) return <>{fallback ?? <Skeleton className={cn('h-32', className)} />}</>
  if (has(feature)) return <>{children}</>

  const copy = FEATURE_COPY[feature] ?? {
    title: 'A paid feature',
    body: 'This is available on a paid plan.',
    plan: 'Premium',
  }

  if (compact) {
    return (
      <div className={cn('flex items-center gap-2.5 rounded-lg border border-border bg-raised px-3 py-2.5', className)}>
        <Lock className="size-4 shrink-0 text-subtle" aria-hidden />
        <p className="text-secondary min-w-0 flex-1 text-muted">
          {copy.title} is a {copy.plan} feature.
        </p>
        <Link to="/vault/settings/billing">
          <Button size="sm" variant="secondary">
            Upgrade
          </Button>
        </Link>
      </div>
    )
  }

  return (
    <div
      className={cn(
        'rounded-card border border-border bg-surface p-6 text-center',
        className,
      )}
    >
      <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-2xl border border-border bg-raised text-brand">
        <Sparkles className="size-5" aria-hidden />
      </div>
      <div className="mb-2 flex items-center justify-center gap-2">
        <h3 className="text-body font-semibold text-fg">{copy.title}</h3>
        <Badge tone="brand">{copy.plan}</Badge>
      </div>
      <p className="text-secondary mx-auto max-w-sm leading-relaxed text-muted">{copy.body}</p>
      <div className="mt-5">
        <Link to="/vault/settings/billing">
          <Button>See plans</Button>
        </Link>
      </div>
      {entitlements.tier !== 'free' && (
        <p className="text-caption mt-3 text-subtle">
          You are on {entitlements.tier}. This one needs {copy.plan}.
        </p>
      )}
    </div>
  )
}

/**
 * Inline "this is paid" marker for menu items and toolbar buttons — the places where a
 * whole card would be absurd but the control still must not look available.
 */
export function LockedBadge({ feature }: { feature: FeatureKey }) {
  const { has, isResolved } = useEntitlements()
  if (!isResolved || has(feature)) return null
  return (
    <Badge tone="neutral" icon={<Lock className="size-3" aria-hidden />}>
      {FEATURE_COPY[feature]?.plan ?? 'Paid'}
    </Badge>
  )
}
