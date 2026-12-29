import { cn } from '@/lib/utils'

/**
 * Row primitives shared by the app sidebar and the vault's filter panel, so a "place"
 * in one and a "filter" in the other read as the same kind of control.
 */

export function NavGroup({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      {label && (
        <div className="px-3 pb-1 text-caption font-medium tracking-wide text-subtle uppercase">
          {label}
        </div>
      )}
      {children}
    </div>
  )
}

/**
 * A nav row splits two jobs that used to share one colour.
 *
 * The active row was `text-brand` throughout — icon and label alike — which read as "the
 * whole row turned gold" and, in light mode, put brass on cream at **4.41:1**, under AA.
 * Now the ICON carries the colour and the LABEL carries the legibility (`text-fg`, 15.77:1
 * on the same ground), with a left accent bar marking position. The icon uses
 * `--brand-on-soft`, the darker step of the brass ramp, which is the only brand value that
 * passes on `--brand-soft`.
 *
 * The bar is always in the DOM and fades in, so switching pages animates rather than
 * popping, and an inactive row reserves the same space — no 3px reflow on hover.
 */
export const navItemClass = (active: boolean) =>
  cn(
    'group relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm',
    'transition-colors',
    'before:absolute before:top-1/2 before:left-0 before:h-5 before:w-[3px]',
    'before:-translate-y-1/2 before:rounded-r-full before:bg-brand',
    'before:transition-opacity before:duration-150',
    active
      ? 'bg-brand-soft font-medium text-fg before:opacity-100'
      : 'text-muted before:opacity-0 hover:bg-raised hover:text-fg',
  )

/** Resting icons sit a step below their label; the active one is the only brand colour in the row. */
export const navIconClass = (active: boolean) =>
  cn('transition-colors', active ? 'text-brand-on-soft' : 'text-subtle group-hover:text-brand')

export function NavCount({ value }: { value: number }) {
  return (
    <span className="shrink-0 rounded-full bg-raised px-1.5 py-0.5 text-caption tabular-nums text-subtle">
      {value}
    </span>
  )
}
