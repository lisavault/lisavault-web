import { useQuery } from '@tanstack/react-query'

import { adminAnalyticsApi } from '@/lib/api/admin-endpoints'
import { Card, CardBody, CardHeader, Skeleton } from '@/components/ui/surface'
import { PageHeading, ZeroKnowledgeNote } from '@/components/admin/AdminShell'
import { BarRows, CohortHeatmap, DataTable, StatTile, TableToggle } from '@/components/admin/charts'
import { compact } from '@/components/admin/format'

/**
 * Are people coming back, on what, and how full are their vaults.
 *
 * Retention is the panel worth looking at: for a password manager, week-4 return is the
 * whole product. Somebody who stopped opening it did not switch to a competitor, they
 * went back to reusing one password, and the churn shows up here weeks before it shows
 * up anywhere else.
 */
export default function AdminEngagementPage() {
  const engagement = useQuery({
    queryKey: ['admin', 'engagement'],
    queryFn: () => adminAnalyticsApi.engagement(30),
  })
  const retention = useQuery({
    queryKey: ['admin', 'retention'],
    queryFn: () => adminAnalyticsApi.retention(8),
  })
  const vault = useQuery({ queryKey: ['admin', 'vault'], queryFn: adminAnalyticsApi.vault })

  return (
    <>
      <PageHeading
        title="Engagement"
        description="Who comes back, on which platform, and what they keep in there."
      />

      {engagement.isLoading && <Skeleton className="h-28" />}
      {engagement.data && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Daily active" value={engagement.data.dau} />
          <StatTile label="Weekly active" value={engagement.data.wau} />
          <StatTile
            label="Stickiness"
            value={`${engagement.data.stickinessPct}%`}
            hint="Daily ÷ monthly actives. Above 20% is a daily habit."
            tone={engagement.data.stickinessPct >= 20 ? 'good' : 'neutral'}
          />
          <StatTile
            label="Came back another day"
            value={engagement.data.returningUsers}
            hint="Signed in on two or more separate days"
          />
        </div>
      )}

      <Card className="mt-4">
        <CardHeader
          title="Weekly retention by signup cohort"
          description="Each row is a week's intake; each cell is how many of them signed in that week."
        />
        <CardBody>
          {retention.isLoading && <Skeleton className="h-52" />}
          {retention.data && (
            <>
              <CohortHeatmap cohorts={retention.data.cohorts} weeks={retention.data.weeks} />
              <p className="text-caption mt-3 text-subtle">
                Week 0 is the signup week and is 100% by construction. Blank cells are weeks
                that have not happened yet for that cohort — not zeros. Measured from sign-in
                events, which are kept for a year.
              </p>
            </>
          )}
        </CardBody>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Platforms"
            description="Distinct accounts seen on each client in the last 30 days."
          />
          <CardBody>
            {engagement.isLoading && <Skeleton className="h-32" />}
            {engagement.data && (
              <>
                <BarRows
                  colorByIndex
                  rows={engagement.data.platforms.map((platform) => ({
                    key: platform.key,
                    label: platform.label,
                    value: platform.users,
                  }))}
                />
                <p className="text-caption mt-3 text-subtle">
                  {engagement.data.multiDeviceUsers} account
                  {engagement.data.multiDeviceUsers === 1 ? '' : 's'} signed in on more than
                  one device. Unrecognised clients get their own row rather than being folded
                  into the biggest one.
                </p>
              </>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="What people store" description="Item types across every vault." />
          <CardBody>
            {vault.isLoading && <Skeleton className="h-32" />}
            {vault.data && (
              <BarRows
                colorByIndex
                rows={vault.data.byType.map((row) => ({
                  key: String(row.type),
                  label: row.label,
                  value: row.count,
                }))}
              />
            )}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Vault sizes"
          description="An average hides the difference between everyone having twelve items and one person having four hundred."
        />
        <CardBody>
          {vault.isLoading && <Skeleton className="h-40" />}
          {vault.data && (
            <>
              <div className="mb-4 grid gap-3 sm:grid-cols-4">
                <StatTile label="Median vault" value={vault.data.median} />
                <StatTile label="Mean vault" value={vault.data.mean} />
                <StatTile label="Largest vault" value={vault.data.largestVault} />
                <StatTile
                  label="In trash"
                  value={vault.data.itemsInTrash}
                  hint={`${compact(vault.data.totalFolders)} folders in use`}
                />
              </div>
              <BarRows
                rows={vault.data.distribution.map((bucket) => ({
                  key: bucket.key,
                  label: bucket.label,
                  value: bucket.users,
                }))}
                valueFormat={(value) => `${value} account${value === 1 ? '' : 's'}`}
              />
              <TableToggle>
                <DataTable
                  columns={['Bucket', 'Accounts']}
                  rows={vault.data.distribution.map((bucket) => [bucket.label, bucket.users])}
                />
              </TableToggle>
              <p className="text-caption mt-3 text-subtle">
                {vault.data.imports} import{vault.data.imports === 1 ? '' : 's'} and{' '}
                {vault.data.exports} export{vault.data.exports === 1 ? '' : 's'} recorded.
              </p>
            </>
          )}
        </CardBody>
      </Card>

      <ZeroKnowledgeNote className="mt-6" />
    </>
  )
}
