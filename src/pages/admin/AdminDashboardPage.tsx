import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { adminAnalyticsApi } from '@/lib/api/admin-endpoints'
import { Card, CardBody, CardHeader, Skeleton } from '@/components/ui/surface'
import { PageHeading, ZeroKnowledgeNote } from '@/components/admin/AdminShell'
import { DataTable, Funnel, StatTile, TableToggle, TimeSeries } from '@/components/admin/charts'
import { compact } from '@/components/admin/format'

/**
 * The console's front page.
 *
 * Ordered by the question it answers: is anyone signing up, are they actually using it,
 * and where do they stop. The security posture panel sits last because it is a standing
 * number rather than a daily one.
 */

const RANGES = [
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: '12 months' },
]

export default function AdminDashboardPage() {
  const [days, setDays] = useState(90)

  const overview = useQuery({ queryKey: ['admin', 'overview'], queryFn: adminAnalyticsApi.overview })
  const growth = useQuery({
    queryKey: ['admin', 'growth', days],
    queryFn: () => adminAnalyticsApi.growth(days),
  })
  const funnel = useQuery({ queryKey: ['admin', 'funnel'], queryFn: adminAnalyticsApi.funnel })

  const data = overview.data

  return (
    <>
      <PageHeading
        title="Overview"
        description="How LisaVault is doing — signups, activation and daily use."
      />

      {overview.isLoading && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-28" />
          ))}
        </div>
      )}

      {overview.isError && (
        <Card>
          <CardBody>
            <p className="text-secondary text-danger">Could not load the overview.</p>
          </CardBody>
        </Card>
      )}

      {data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile
              label="Registered accounts"
              value={data.users.total}
              delta={data.users.growth30dPct}
              deltaLabel="vs prior 30d"
              hint={`${data.users.newToday} today · ${data.users.new7d} this week`}
            />
            <StatTile
              label="Activated"
              value={`${data.users.activatedPct}%`}
              hint={`${compact(data.users.activated)} accounts hold at least one item`}
              tone={data.users.activatedPct >= 60 ? 'good' : 'neutral'}
            />
            <StatTile
              label="Daily active"
              value={data.engagement.dau}
              hint={`${compact(data.engagement.wau)} weekly · ${compact(data.engagement.mau)} monthly`}
            />
            <StatTile
              label="Items stored"
              value={data.vault.items}
              hint={`${data.vault.avgItemsPerActivatedUser} average per active vault`}
            />
          </div>

          <Card className="mt-4">
            <CardHeader
              title="Signups and daily actives"
              description="IST days. A quiet day is a zero, not a gap."
              action={
                <div className="flex gap-1 rounded-lg border border-border bg-raised p-0.5">
                  {RANGES.map((range) => (
                    <button
                      key={range.days}
                      type="button"
                      onClick={() => setDays(range.days)}
                      className={
                        days === range.days
                          ? 'text-caption rounded-md bg-surface px-2.5 py-1 font-medium text-fg'
                          : 'text-caption rounded-md px-2.5 py-1 text-muted hover:text-fg'
                      }
                    >
                      {range.label}
                    </button>
                  ))}
                </div>
              }
            />
            <CardBody>
              {growth.isLoading && <Skeleton className="h-60" />}
              {growth.data && (
                <>
                  <TimeSeries
                    labels={growth.data.series.map((point) => point.day)}
                    series={[
                      {
                        key: 'signups',
                        label: 'New signups',
                        values: growth.data.series.map((point) => point.signups),
                        fill: true,
                      },
                      {
                        key: 'active',
                        label: 'Active that day',
                        values: growth.data.series.map((point) => point.activeUsers),
                      },
                    ]}
                  />
                  <TableToggle>
                    <DataTable
                      columns={['Day', 'Signups', 'Active', 'Total accounts']}
                      rows={growth.data.series.map((point) => [
                        point.day,
                        point.signups,
                        point.activeUsers,
                        point.totalUsers,
                      ])}
                    />
                  </TableToggle>
                </>
              )}
            </CardBody>
          </Card>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Activation funnel"
                description="Everyone who has ever signed up, and how far they got."
              />
              <CardBody>
                {funnel.isLoading && <Skeleton className="h-52" />}
                {funnel.data && <Funnel steps={funnel.data.steps} />}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Safety net"
                description="The two things that decide whether a locked-out user is recoverable."
              />
              <CardBody className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <StatTile
                    label="Have a Recovery Kit"
                    value={`${data.security.withRecoveryKitPct}%`}
                    hint={`${compact(data.security.withRecoveryKit)} of ${compact(data.users.total)} accounts`}
                    tone={data.security.withRecoveryKitPct >= 90 ? 'good' : 'warn'}
                  />
                  <StatTile
                    label="Two-factor on login"
                    value={`${data.security.withTwoFactorPct}%`}
                    hint={`${compact(data.security.withTwoFactor)} accounts`}
                  />
                </div>
                <p className="text-caption text-muted">
                  An account with no Recovery Kit has exactly one way in. If the master
                  password goes, the vault goes with it — there is no reset, by design.
                  This number is a support-load forecast, not a vanity metric.
                </p>
              </CardBody>
            </Card>
          </div>

          <ZeroKnowledgeNote className="mt-6" />
        </>
      )}
    </>
  )
}
