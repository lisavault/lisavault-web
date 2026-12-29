import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { adminAnalyticsApi, adminUsersApi } from '@/lib/api/admin-endpoints'
import { Card, CardBody, CardHeader, Skeleton } from '@/components/ui/surface'
import { PageHeading } from '@/components/admin/AdminShell'
import { BarRows, DataTable, StatTile, TableToggle, TimeSeries } from '@/components/admin/charts'
import { ADMIN_ACTION_LABELS, EVENT_LABELS, istDateTime, labelFor } from '@/components/admin/format'

/**
 * Security posture and the operator trail.
 *
 * Two audiences on one page, deliberately. The top half is "how exposed are our users";
 * the bottom half is "what have we been doing in here" — and the second is the one that
 * matters if this console is ever the thing that goes wrong. Reads are logged as well as
 * writes, so "who looked at that account" has an answer.
 */
export default function AdminSecurityPage() {
  const security = useQuery({
    queryKey: ['admin', 'security'],
    queryFn: () => adminAnalyticsApi.security(90),
  })
  const audit = useQuery({
    queryKey: ['admin', 'audit'],
    queryFn: () => adminUsersApi.auditLog({ page: 1 }),
  })

  return (
    <>
      <PageHeading
        title="Security"
        description="Account protection across the user base, and the operator action trail."
      />

      {security.isLoading && <Skeleton className="h-28" />}
      {security.data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              label="No Recovery Kit"
              value={security.data.adoption.withoutRecoveryKit}
              hint="Unrecoverable if the master password is lost"
              tone={security.data.adoption.withoutRecoveryKit > 0 ? 'warn' : 'good'}
            />
            <StatTile
              label="Two-factor enabled"
              value={`${security.data.adoption.twoFactorPct}%`}
              hint={`${security.data.adoption.twoFactor} accounts`}
            />
            <StatTile
              label="Password hint set"
              value={`${security.data.adoption.passwordHintPct}%`}
              hint={`${security.data.adoption.passwordHint} accounts`}
            />
            <StatTile
              label="Recovery Kits used"
              value={security.data.recoveriesUsed}
              hint={`In the last ${security.data.days} days`}
            />
          </div>

          <Card className="mt-4">
            <CardHeader
              title="Failed sign-ins"
              description="A spike here is either somebody spraying credentials, or a real user stuck at the door."
            />
            <CardBody>
              <TimeSeries
                height={200}
                labels={security.data.failedLogins.map((row) => row.day)}
                series={[
                  {
                    key: 'failed',
                    label: 'Failed sign-ins',
                    values: security.data.failedLogins.map((row) => row.count),
                    fill: true,
                    color: '#e0625f',
                  },
                ]}
                emptyMessage="No failed sign-ins in this window."
              />
              <TableToggle>
                <DataTable
                  columns={['Day', 'Failed sign-ins']}
                  rows={security.data.failedLogins.map((row) => [row.day, row.count])}
                />
              </TableToggle>
            </CardBody>
          </Card>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="What users did"
                description={`Security events across all accounts, last ${security.data.days} days.`}
              />
              <CardBody>
                <BarRows
                  rows={security.data.eventMix.slice(0, 8).map((row) => ({
                    key: row.event,
                    label: labelFor(EVENT_LABELS, row.event),
                    value: row.count,
                  }))}
                />
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Key derivation"
                description="Argon2id is the default; PBKDF2 is the fallback for devices that cannot spare 64 MB."
              />
              <CardBody>
                <BarRows
                  colorByIndex
                  rows={security.data.kdf.map((row) => ({
                    key: row.type,
                    label: row.type === 'pbkdf2' ? 'PBKDF2 (600k)' : 'Argon2id (64 MB)',
                    value: row.count,
                  }))}
                  valueFormat={(value) => `${value} account${value === 1 ? '' : 's'}`}
                />
              </CardBody>
            </Card>
          </div>
        </>
      )}

      <Card className="mt-4">
        <CardHeader
          title="Operator trail"
          description="Every console action, including the reads. Kept for two years."
        />
        <CardBody>
          {audit.isLoading && <Skeleton className="h-40" />}
          {audit.data && audit.data.entries.length === 0 && (
            <p className="text-secondary text-muted">Nothing logged yet.</p>
          )}
          <div className="space-y-2">
            {audit.data?.entries.map((entry) => (
              <div
                key={entry.id}
                className="text-secondary flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2 last:border-0"
              >
                <span className="text-fg">
                  {labelFor(ADMIN_ACTION_LABELS, entry.action)}
                  {entry.target && (
                    <>
                      {' · '}
                      {entry.targetUserId ? (
                        <Link to={`/admin/users/${entry.targetUserId}`} className="text-brand">
                          {entry.target}
                        </Link>
                      ) : (
                        <span className="text-muted">{entry.target}</span>
                      )}
                    </>
                  )}
                </span>
                <span className="text-caption text-subtle">
                  {entry.admin} · {entry.ip || 'no address'} · {istDateTime(entry.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </>
  )
}
