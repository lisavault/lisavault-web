import { useQuery } from '@tanstack/react-query'

import { billingApi, type Entitlements, type FeatureKey } from '@/lib/api/endpoints'
import { useSessionStore } from '@/stores/session'

/**
 * What this account is allowed to do.
 *
 * One source of truth for every paywall in the UI, fetched from the server rather than
 * derived from the tier name locally. The rule: **never branch on `plan.tier` in a
 * component.** Branch on a feature or a limit. Tier names change, tiers get renamed and
 * merged, and a comped account has a tier it never paid for — the entitlement set
 * survives all of that, and it is literally the object the server enforces on.
 *
 * While gating is off, `paidLive` is false and every feature is present, so nothing in
 * the UI is hidden. Turning gating on is a server-side env change and the client needs
 * no release — which is the whole point of resolving it server-side.
 */

/** Everything locked. What a component sees before the fetch lands or if it fails. */
const CLOSED: Entitlements = {
  tier: 'free',
  effectiveTier: 'free',
  paidLive: true,
  features: [],
  limits: {
    attachmentTotalBytes: 0,
    attachmentFileBytes: 0,
    emergencyContacts: 0,
    familyMembers: 0,
    sharedCollections: 0,
  },
}

export function useEntitlements() {
  const status = useSessionStore((state) => state.status)

  const query = useQuery({
    queryKey: ['billing', 'subscription'],
    queryFn: billingApi.subscription,
    enabled: status === 'unlocked' || status === 'locked',
    // Plans change when a payment lands or an operator grants one — rare, but a stale
    // read here is a user who paid and still sees a paywall. A minute is the compromise.
    staleTime: 60_000,
  })

  // Fails CLOSED. An upgrade prompt shown to somebody who already paid is an annoyance
  // they can fix by reloading; an unlocked feature the server then refuses is a broken
  // flow with a 402 in the middle of it.
  const entitlements = query.data?.entitlements ?? CLOSED

  return {
    entitlements,
    plan: query.data?.plan ?? null,
    isLoading: query.isLoading,
    /** True once we actually know — use it to render a skeleton rather than a paywall. */
    isResolved: !query.isLoading && !query.isError,
    has: (feature: FeatureKey) => entitlements.features.includes(feature),
    limit: (key: keyof Entitlements['limits']) => entitlements.limits[key] ?? 0,
  }
}

export type UseEntitlements = ReturnType<typeof useEntitlements>
