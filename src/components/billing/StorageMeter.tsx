import { useQuery } from '@tanstack/react-query'
import { HardDrive } from 'lucide-react'

import { attachmentsApi, FEATURE } from '@/lib/api/endpoints'
import { formatBytes } from '@/lib/vault/attachments'
import { useEntitlements } from '@/hooks/use-entitlements'
import { Card, CardBody, CardHeader, Skeleton } from '@/components/ui/surface'
import { cn } from '@/lib/utils'

/**
 * Attachment storage usage.
 *
 * A meter rather than a number, because "412 MB used" means nothing without the ceiling
 * beside it. The fill carries severity — brand while there is room, amber past 75%,
 * red past 90% — and the track is a lighter step of the same ramp so the state reads
 * across the whole bar rather than only where the fill happens to end.
 *
 * The figures come from the server in the same response that lists the files, so the
 * bar can never disagree with what an upload will actually be allowed to do.
 */
export function StorageMeter({ className }: { className?: string }) {
  const { has, isResolved } = useEntitlements()

  const usage = useQuery({
    queryKey: ['attachments', 'usage'],
    queryFn: () => attachmentsApi.list(),
    enabled: isResolved && has(FEATURE.FILE_ATTACHMENTS),
  })

  if (!isResolved) return <Skeleton className={cn('h-32', className)} />
  if (!has(FEATURE.FILE_ATTACHMENTS)) return null

  const bytes = usage.data?.usage.bytes ?? 0
  const limit = usage.data?.usage.limitBytes ?? 0
  const files = usage.data?.usage.files ?? 0
  const pct = limit > 0 ? Math.min(100, (bytes / limit) * 100) : 0

  const tone =
    pct >= 90 ? 'danger'
    : pct >= 75 ? 'warning'
    : 'brand'

  return (
    <Card className={className}>
      <CardHeader
        title="File storage"
        description="Attachments across every item in your vault."
      />
      <CardBody className="pt-4">
        {usage.isLoading ? (
          <Skeleton className="h-10" />
        ) : (
          <>
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <span className="text-secondary text-fg">
                {formatBytes(bytes)}
                <span className="text-subtle"> of {formatBytes(limit)}</span>
              </span>
              <span className="text-caption text-subtle">
                {files} file{files === 1 ? '' : 's'}
              </span>
            </div>

            <div
              className={cn(
                'h-2 w-full overflow-hidden rounded-full',
                tone === 'brand' && 'bg-brand-soft',
                tone === 'warning' && 'bg-warning-soft',
                tone === 'danger' && 'bg-danger-soft',
              )}
              role="progressbar"
              aria-valuenow={Math.round(pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${formatBytes(bytes)} of ${formatBytes(limit)} used`}
            >
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-300',
                  tone === 'brand' && 'bg-brand-solid',
                  tone === 'warning' && 'bg-warning',
                  tone === 'danger' && 'bg-danger',
                )}
                style={{ width: `${Math.max(bytes > 0 ? 2 : 0, pct)}%` }}
              />
            </div>

            {pct >= 90 && (
              <p className="text-caption mt-2 flex items-center gap-1.5 text-danger">
                <HardDrive className="size-3.5 shrink-0" aria-hidden />
                Almost full. Remove a file before attaching another.
              </p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  )
}
