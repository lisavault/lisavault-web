import type { HTMLAttributes, ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

import { cn } from '@/lib/utils'
import { LoadingMark } from '@/components/ui/logo'

/** Surfaces, badges, and the small states every screen needs. */

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-card border border-border bg-surface', className)}
      {...props}
    />
  )
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-start justify-between gap-4 p-5 pb-0', className)}>
      <div className="min-w-0 space-y-1">
        <h3 className="text-lead leading-tight font-semibold text-fg">{title}</h3>
        {description && <p className="text-secondary leading-relaxed text-muted">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />
}

type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'accent'

const TONES: Record<Tone, string> = {
  neutral: 'bg-raised text-muted border-border',
  brand: 'bg-brand-soft text-brand-on-soft border-brand/25',
  success: 'bg-success-soft text-success border-success/25',
  warning: 'bg-warning-soft text-warning border-warning/25',
  danger: 'bg-danger-soft text-danger border-danger/25',
  accent: 'bg-accent-soft text-accent border-accent/25',
}

export function Badge({
  tone = 'neutral',
  className,
  children,
  icon,
}: {
  tone?: Tone
  className?: string
  children: ReactNode
  icon?: ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5',
        'text-caption font-medium tracking-wide whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  )
}

export function Separator({ className }: { className?: string }) {
  return <div className={cn('h-px w-full bg-border', className)} role="separator" />
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 text-muted" role="status">
      <Loader2 className={cn('size-4 animate-spin', className)} aria-hidden />
      {label && <span className="text-sm">{label}</span>}
      <span className="sr-only">{label ?? 'Loading'}</span>
    </div>
  )
}

/**
 * Full-page loader, for route transitions and the initial bootstrap.
 *
 * Uses the same mark `index.html` paints before the bundle exists, so the handoff from
 * boot to app shows no seam.
 *
 * Deliberately NOT `<Spinner />`, whose 16px is right beside a button label and nearly
 * invisible alone in the middle of a viewport — which is what made a loading app look
 * like a broken one.
 */
export function PageLoader({ label }: { label?: string }) {
  return (
    <div
      className="flex min-h-[60vh] flex-col items-center justify-center gap-4"
      role="status"
    >
      <LoadingMark />
      {label && <p className="text-secondary text-muted">{label}</p>}
      <span className="sr-only">{label ?? 'Loading'}</span>
    </div>
  )
}

/**
 * Empty state. Every list in the app uses this rather than showing nothing —
 * an empty vault should tell you what to do next, not look broken.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center px-6 py-16 text-center',
        className,
      )}
    >
      {icon && (
        <div className="mb-4 flex size-14 items-center justify-center rounded-2xl border border-border bg-raised text-subtle">
          {icon}
        </div>
      )}
      <h3 className="text-body font-semibold text-fg">{title}</h3>
      {description && (
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

/** Loading placeholder shaped like the content it replaces. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} aria-hidden />
}
