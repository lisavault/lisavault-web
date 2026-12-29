import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Ban, CircleCheck, Sparkles } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import { adminUsersApi } from '@/lib/api/admin-endpoints'
import { useAdminSessionStore } from '@/stores/admin-session'
import { Badge, Card, CardBody, CardHeader, Skeleton } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/controls'
import { ConfirmDialog } from '@/components/ui/overlay'
import { PageHeading } from '@/components/admin/AdminShell'
import { StatTile } from '@/components/admin/charts'
import { EVENT_LABELS, istDate, istDateTime, labelFor, since } from '@/components/admin/format'

const TYPE_LABELS: Record<number, string> = {
  1: 'Logins',
  2: 'Secure notes',
  3: 'Cards',
  4: 'Identities',
}

/**
 * One account, in as much detail as exists.
 *
 * The disclosure line at the bottom is not decoration. An operator opening this page is
 * the person most likely to be asked "what can you see about me?", and the honest
 * answer is on the same screen as the data itself.
 *
 * Note what is missing: there is no delete action. Deleting a vault is irreversible in
 * the strongest sense — the ciphertext is the only copy and nobody holds the key — so it
 * stays in the dry-run-by-default script, where it takes a deliberate `--apply`.
 */
export default function AdminUserDetailPage() {
  const { id = '' } = useParams()
  const queryClient = useQueryClient()
  const role = useAdminSessionStore((state) => state.admin?.role)
  const [confirming, setConfirming] = useState<null | 'disable' | 'enable'>(null)
  const [tier, setTier] = useState<string | null>(null)
  const [grantDays, setGrantDays] = useState('0')

  const detail = useQuery({
    queryKey: ['admin', 'user', id],
    queryFn: () => adminUsersApi.detail(id),
    enabled: !!id,
  })

  const setStatus = useMutation({
    mutationFn: (isActive: boolean) => adminUsersApi.setStatus(id, isActive),
    onSuccess: (_result, isActive) => {
      toast.success(isActive ? 'Account re-enabled' : 'Account disabled and signed out everywhere')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'user', id] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not change the account status.')
    },
  })

  const setPlan = useMutation({
    mutationFn: () =>
      adminUsersApi.setPlan(id, tier ?? 'free', {
        days: Number(grantDays) > 0 ? Number(grantDays) : undefined,
      }),
    onSuccess: (result) => {
      toast.success(`Plan set to ${result.plan.tier}`)
      void queryClient.invalidateQueries({ queryKey: ['admin', 'user', id] })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not change the plan.')
    },
  })

  if (detail.isLoading) return <Skeleton className="h-96" />

  if (detail.isError || !detail.data) {
    return (
      <Card>
        <CardBody>
          <p className="text-secondary text-danger">Could not load this account.</p>
          <Link to="/admin/users" className="text-secondary mt-2 inline-block text-brand">
            Back to accounts
          </Link>
        </CardBody>
      </Card>
    )
  }

  const { user, sessions, events, disclosure } = detail.data

  return (
    <>
      <Link
        to="/admin/users"
        className="text-caption mb-3 inline-flex items-center gap-1.5 text-muted hover:text-fg"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All accounts
      </Link>

      <PageHeading
        title={user.email}
        description={`Signed up ${since(user.createdAt)} · last seen ${since(user.lastLoginAt)}`}
        action={
          role === 'owner' ? (
            user.isActive ? (
              <Button
                variant="danger"
                icon={<Ban className="size-4" />}
                onClick={() => setConfirming('disable')}
              >
                Disable account
              </Button>
            ) : (
              <Button
                variant="secondary"
                icon={<CircleCheck className="size-4" />}
                onClick={() => setConfirming('enable')}
              >
                Re-enable account
              </Button>
            )
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-wrap gap-1.5">
        {user.isActive ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Disabled</Badge>}
        {user.emailVerified ? (
          <Badge tone="neutral">Email verified</Badge>
        ) : (
          <Badge tone="warning">Email unverified</Badge>
        )}
        {user.hasRecoveryKit ? (
          <Badge tone="success">Recovery Kit kept</Badge>
        ) : (
          <Badge tone="warning">No Recovery Kit</Badge>
        )}
        {user.twoFactorEnabled && <Badge tone="brand">Two-factor on</Badge>}
        <Badge tone="neutral">{user.kdf}</Badge>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Items" value={user.items} hint={`${user.itemsInTrash} in trash`} />
        <StatTile label="Folders" value={user.folders} />
        <StatTile label="Active devices" value={sessions.length} />
        <StatTile label="Plan" value={user.tier} hint={user.planStatus} />
      </div>

      {role === 'owner' && (
        <Card className="mt-4">
          <CardHeader
            title="Plan"
            description="Grant a tier by hand — for testing a paywall from both sides, or comping an account."
            action={
              <div className="text-right">
                <Badge tone={user.tier === 'free' ? 'neutral' : 'brand'}>{user.tier}</Badge>
                {user.planProvider === 'manual' && (
                  <p className="text-caption mt-1 text-subtle">granted by hand</p>
                )}
              </div>
            }
          />
          <CardBody>
            <div className="flex flex-wrap items-end gap-2">
              <Select
                label="Tier"
                value={tier ?? user.tier}
                onValueChange={setTier}
                options={[
                  { value: 'free', label: 'Free' },
                  { value: 'premium', label: 'Premium' },
                  { value: 'family', label: 'Family' },
                ]}
              />
              <Select
                label="Expires after"
                value={grantDays}
                onValueChange={setGrantDays}
                options={[
                  { value: '0', label: 'No end date' },
                  { value: '7', label: '7 days' },
                  { value: '30', label: '30 days' },
                  { value: '365', label: '1 year' },
                ]}
              />
              <Button
                icon={<Sparkles className="size-4" />}
                loading={setPlan.isPending}
                disabled={(tier ?? user.tier) === user.tier && Number(grantDays) === 0}
                onClick={() => setPlan.mutate()}
              >
                Apply
              </Button>
            </div>
            <p className="text-caption mt-3 text-subtle">
              {user.planEndsAt
                ? `Current plan ends ${istDate(user.planEndsAt)}.`
                : 'No end date on the current plan.'}{' '}
              A hand-granted plan is marked <code>manual</code> so it is never counted as
              revenue once billing is live. Takes effect on their next request — the tier is
              read fresh from the database on every call, not carried in their token.
            </p>
          </CardBody>
        </Card>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="What they store" description="Type counts only." />
          <CardBody className="space-y-2">
            {user.itemsByType.map((row) => (
              <div key={row.type} className="text-secondary flex justify-between">
                <span className="text-muted">{TYPE_LABELS[row.type] ?? `Type ${row.type}`}</span>
                <span className="text-fg tabular-nums">{row.count}</span>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Signed-in devices" description="Sessions still live." />
          <CardBody className="space-y-3">
            {sessions.length === 0 && (
              <p className="text-secondary text-muted">No live sessions.</p>
            )}
            {sessions.map((session) => (
              <div key={session.id} className="text-secondary">
                <p className="text-fg">{session.deviceName || 'Unnamed device'}</p>
                <p className="text-caption text-subtle">
                  {session.ip || 'no address recorded'} · active {since(session.lastUsedAt)}
                </p>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Security activity"
          description="The same log this person sees in their own settings. Account-level events only — never which item."
        />
        <CardBody>
          {events.length === 0 && <p className="text-secondary text-muted">Nothing recorded yet.</p>}
          <div className="space-y-2">
            {events.map((event) => (
              <div
                key={event.id}
                className="text-secondary flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2 last:border-0"
              >
                <span className="text-fg">{labelFor(EVENT_LABELS, event.event)}</span>
                <span className="text-caption text-subtle">
                  {event.deviceName ? `${event.deviceName} · ` : ''}
                  {istDateTime(event.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      <p className="text-caption mt-6 text-subtle">{disclosure}</p>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={confirming === 'disable' ? 'Disable this account?' : 'Re-enable this account?'}
        description={
          confirming === 'disable'
            ? 'They will be signed out on every device immediately and will not be able to sign in. '
              + 'Their vault is untouched and comes back exactly as it was if you re-enable them.'
            : 'They will be able to sign in again. Their vault was never altered.'
        }
        confirmLabel={confirming === 'disable' ? 'Disable account' : 'Re-enable account'}
        destructive={confirming === 'disable'}
        onConfirm={() => {
          setStatus.mutate(confirming === 'enable')
          setConfirming(null)
        }}
      />
    </>
  )
}
