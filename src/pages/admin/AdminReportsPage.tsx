import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Ban, Check, Trash2, Undo2 } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import {
  adminSendReportsApi,
  type AdminSendReport,
  type AdminSendReportAction,
} from '@/lib/api/admin-endpoints'
import { useAdminSessionStore } from '@/stores/admin-session'
import { Badge, Card, CardBody, EmptyState, Skeleton } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/controls'
import { ConfirmDialog } from '@/components/ui/overlay'
import { PageHeading } from '@/components/admin/AdminShell'
import { istDateTime } from '@/components/admin/format'

/**
 * Reports made from the page where somebody opened a Send.
 *
 * We cannot read a Send, so there is nothing here to "review": a report is what the
 * reader told us, plus who owned the link. The operator's choices are to dismiss it,
 * remove that account's live Sends, or (for a Send-only account) switch the account off.
 */

const FILTERS = [
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
  { value: 'all', label: 'All' },
]

const REASON: Record<AdminSendReport['reason'], string> = {
  scam: 'Scam or fraud',
  harassment: 'Harassment',
  illegal: 'Illegal content',
  other: 'Something else',
}

const CONFIRM: Record<
  AdminSendReportAction,
  { title: string; description: string; label: string; destructive: boolean }
> = {
  dismiss: {
    title: 'Dismiss this report?',
    description: 'Nothing is removed. Only this one report is closed.',
    label: 'Dismiss',
    destructive: false,
  },
  remove_sends: {
    title: 'Remove this account’s Sends?',
    description:
      'Every Send this account has made stops working at once. This cannot be undone. '
      + 'All open reports against the account are closed.',
    label: 'Remove Sends',
    destructive: true,
  },
  disable_sender: {
    title: 'Switch off this Send account?',
    description:
      'Its Sends are removed, it is signed out everywhere and it cannot make new Sends. '
      + 'You can switch it back on later; the removed Sends do not come back.',
    label: 'Switch off account',
    destructive: true,
  },
}

export default function AdminReportsPage() {
  const role = useAdminSessionStore((state) => state.admin?.role)
  const isOwner = role === 'owner'
  const [status, setStatus] = useState<'open' | 'closed' | 'all'>('open')
  const [pending, setPending] = useState<{ report: AdminSendReport; action: AdminSendReportAction } | null>(null)
  const queryClient = useQueryClient()

  const list = useQuery({
    queryKey: ['admin', 'send-reports', status],
    queryFn: () => adminSendReportsApi.list(status),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'send-reports'] })
  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : 'That did not work. Try again.')

  const act = useMutation({
    mutationFn: (input: { id: string; action: AdminSendReportAction }) =>
      adminSendReportsApi.act(input.id, input.action),
    onSuccess: (result) => {
      toast.success(
        result.removedSends > 0
          ? `Done — ${result.removedSends} Send${result.removedSends === 1 ? '' : 's'} removed`
          : `Done — ${result.outcome}`,
      )
      void refresh()
    },
    onError: fail,
  })

  const reEnable = useMutation({
    mutationFn: (accountId: string) => adminSendReportsApi.setSenderStatus(accountId, true),
    onSuccess: () => {
      toast.success('Send account switched back on')
      void refresh()
    },
    onError: fail,
  })

  const reports = list.data?.reports ?? []
  const confirm = pending ? CONFIRM[pending.action] : null

  return (
    <>
      <PageHeading
        title="Reports"
        description={
          list.data
            ? `${list.data.openCount} open. Readers report a Send from the page where they opened it.`
            : 'Readers report a Send from the page where they opened it.'
        }
        action={
          <Select
            label="Filter"
            value={status}
            onValueChange={(value) => setStatus(value as 'open' | 'closed' | 'all')}
            options={FILTERS}
          />
        }
      />

      {list.isLoading && <Skeleton className="h-64" />}

      {list.isError && (
        <Card>
          <EmptyState
            title="Could not load reports"
            description="This is a loading problem, not an empty list. Reload the page to try again."
          />
        </Card>
      )}

      {list.isSuccess && reports.length === 0 && (
        <Card>
          <EmptyState title="Nothing here" description="No reports match this filter." />
        </Card>
      )}

      <div className="space-y-3">
        {reports.map((report) => {
          const sendOnly = report.ownerKind === 'sender'
          return (
            <Card key={report.id}>
              <CardBody>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={report.status === 'open' ? 'warning' : 'neutral'}>
                        {report.status === 'open' ? 'Open' : `Closed · ${report.outcome ?? 'closed'}`}
                      </Badge>
                      <span className="text-secondary font-medium text-fg">
                        {REASON[report.reason] ?? report.reason}
                      </span>
                    </div>
                    <p className="text-caption mt-1 text-muted">
                      Reported {istDateTime(report.createdAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Badge tone="neutral">{sendOnly ? 'Send-only account' : 'Vault account'}</Badge>
                    {report.ownerActive === false && <Badge tone="danger">Switched off</Badge>}
                  </div>
                </div>

                {report.note && (
                  <p className="text-secondary mt-3 whitespace-pre-wrap rounded-lg border border-border bg-raised p-3 text-fg">
                    {report.note}
                  </p>
                )}

                <dl className="text-caption mt-3 grid gap-x-6 gap-y-1 text-muted sm:grid-cols-2">
                  <div>
                    <dt className="inline">Made by: </dt>
                    <dd className="inline text-fg">
                      {report.ownerEmail === null ? (
                        'account no longer exists'
                      ) : sendOnly ? (
                        report.ownerEmail
                      ) : (
                        <Link to={`/admin/users/${report.ownerId}`} className="text-brand hover:underline">
                          {report.ownerEmail}
                        </Link>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline">Account since: </dt>
                    <dd className="inline text-fg">
                      {report.ownerSince ? istDateTime(report.ownerSince) : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline">Reports against this account: </dt>
                    <dd className="inline text-fg">{report.reportsAgainstOwner}</dd>
                  </div>
                  <div>
                    <dt className="inline">Sends still working: </dt>
                    <dd className="inline text-fg">{report.ownerLiveSends}</dd>
                  </div>
                </dl>

                {isOwner && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {report.status === 'open' && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Check className="size-4" />}
                          onClick={() => setPending({ report, action: 'dismiss' })}
                        >
                          Dismiss
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Trash2 className="size-4" />}
                          onClick={() => setPending({ report, action: 'remove_sends' })}
                        >
                          Remove Sends
                        </Button>
                        {sendOnly && report.ownerActive !== false && (
                          <Button
                            size="sm"
                            variant="danger"
                            icon={<Ban className="size-4" />}
                            onClick={() => setPending({ report, action: 'disable_sender' })}
                          >
                            Switch off account
                          </Button>
                        )}
                      </>
                    )}
                    {sendOnly && report.ownerActive === false && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Undo2 className="size-4" />}
                        loading={reEnable.isPending}
                        onClick={() => reEnable.mutate(report.ownerId)}
                      >
                        Switch account back on
                      </Button>
                    )}
                    {!sendOnly && report.status === 'open' && (
                      <p className="text-caption self-center text-muted">
                        To disable a vault account, open it from Accounts.
                      </p>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          )
        })}
      </div>

      {list.data && <p className="text-caption mt-6 text-muted">{list.data.disclosure}</p>}

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={confirm?.title ?? ''}
        description={confirm?.description}
        confirmLabel={confirm?.label}
        destructive={confirm?.destructive}
        onConfirm={() => {
          if (pending) act.mutate({ id: pending.report.id, action: pending.action })
          setPending(null)
        }}
      />
    </>
  )
}
