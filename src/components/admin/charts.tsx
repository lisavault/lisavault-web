import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { cn } from '@/lib/utils'
import { CHART_PALETTE, compact } from './format'

/**
 * Charts for the admin console — inline SVG, no charting library.
 *
 * The vault app ships an 87KB-class bundle and has no chart dependency; adding one for
 * an internal console would be the largest single thing in it. These four forms are all
 * the console needs, and each is under a hundred lines.
 *
 * The palette (fixed slot order, validated in both themes) lives in ./format alongside
 * the number formatter, so this file exports only components.
 */

/** Measures an element so the SVG can be drawn at real pixel size — no stroke scaling. */
function useMeasure<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    setWidth(node.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      setWidth(entries[0].contentRect.width)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return { ref, width }
}


/** Clean axis ticks — 0 / 25 / 50, never 0 / 23.7 / 47.4. */
function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1]
  const rough = max / count
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? magnitude * 10
  const top = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let value = 0; value <= top + 1e-9; value += step) ticks.push(Math.round(value * 100) / 100)
  return ticks
}

const shortDay = (iso: string) => {
  const [, month, day] = iso.split('-')
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${day} ${MONTHS[Number(month) - 1] ?? ''}`
}

// ── stat tile ───────────────────────────────────────────────────

export function StatTile({
  label,
  value,
  delta,
  deltaLabel,
  hint,
  tone = 'neutral',
  spark,
}: {
  label: string
  value: string | number
  /** Signed percentage. Null renders nothing — a dashboard should not invent a trend. */
  delta?: number | null
  deltaLabel?: string
  hint?: ReactNode
  tone?: 'neutral' | 'good' | 'warn'
  spark?: number[]
}) {
  const shown = typeof value === 'number' ? compact(value) : value
  const positive = typeof delta === 'number' && delta > 0
  const negative = typeof delta === 'number' && delta < 0

  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <p className="text-caption font-medium text-subtle">{label}</p>
      <div className="mt-1.5 flex items-end gap-2">
        <span
          className={cn(
            'text-3xl leading-none font-semibold',
            tone === 'good' && 'text-success',
            tone === 'warn' && 'text-warning',
            tone === 'neutral' && 'text-fg',
          )}
        >
          {shown}
        </span>
        {typeof delta === 'number' && (
          <span
            className={cn(
              'text-caption mb-0.5 font-medium',
              positive && 'text-success',
              negative && 'text-danger',
              !positive && !negative && 'text-muted',
            )}
          >
            {positive ? '+' : ''}
            {delta}%{deltaLabel ? ` ${deltaLabel}` : ''}
          </span>
        )}
      </div>
      {hint && <p className="text-caption mt-1.5 text-muted">{hint}</p>}
      {spark && spark.length > 1 && <Sparkline values={spark} />}
    </div>
  )
}

export function Sparkline({ values, color = CHART_PALETTE[0] }: { values: number[]; color?: string }) {
  const width = 120
  const height = 28
  const max = Math.max(...values, 1)
  const step = width / Math.max(1, values.length - 1)
  const path = values
    .map((value, i) => `${i === 0 ? 'M' : 'L'}${(i * step).toFixed(1)},${(height - (value / max) * (height - 4) - 2).toFixed(1)}`)
    .join(' ')

  return (
    <svg className="mt-2.5" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// ── time series ─────────────────────────────────────────────────

export interface TimeSeriesSeries {
  key: string
  label: string
  values: number[]
  /** Defaults to the palette slot for this series' position. */
  color?: string
  /** Area fill under the line, at 10% — reserve it for the series the chart is about. */
  fill?: boolean
}

/**
 * Line/area chart over a dense list of day labels.
 *
 * Interactive by default: a crosshair snaps to the nearest day and a tooltip names
 * every series at that point. That is the relief channel for "no number on every
 * point" — the values are always one hover away, and the table view below each chart
 * carries them for anyone not using a pointer.
 */
export function TimeSeries({
  labels,
  series,
  height = 240,
  valueFormat = compact,
  emptyMessage = 'No activity in this window yet.',
}: {
  labels: string[]
  series: TimeSeriesSeries[]
  height?: number
  valueFormat?: (value: number) => string
  emptyMessage?: string
}) {
  const { ref, width } = useMeasure<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)

  const PAD = { top: 12, right: 14, bottom: 28, left: 48 }
  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const plotH = height - PAD.top - PAD.bottom

  const max = Math.max(1, ...series.flatMap((s) => s.values))
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1]

  const xFor = (index: number) =>
    PAD.left + (labels.length <= 1 ? plotW / 2 : (index / (labels.length - 1)) * plotW)
  const yFor = (value: number) => PAD.top + plotH - (value / top) * plotH

  const onMove = useCallback(
    (event: React.PointerEvent<SVGSVGElement>) => {
      if (plotW <= 0 || labels.length === 0) return
      const rect = event.currentTarget.getBoundingClientRect()
      const x = event.clientX - rect.left - PAD.left
      const index = Math.round((x / plotW) * (labels.length - 1))
      setHover(Math.min(labels.length - 1, Math.max(0, index)))
    },
    [labels.length, plotW, PAD.left],
  )

  const hasData = series.some((s) => s.values.some((v) => v > 0))

  // Which x labels to print — every nth, so they never collide.
  const labelStride = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(plotW / 88))))

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${series.map((s) => s.label).join(' and ')} over ${labels.length} days`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          className="touch-none"
        >
          {/* Gridlines: hairline, solid, one step off the surface. Recessive by design. */}
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={yFor(tick)}
                y2={yFor(tick)}
                stroke="var(--border)"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={yFor(tick) + 4}
                textAnchor="end"
                className="text-caption fill-[var(--subtle)] tabular-nums"
              >
                {compact(tick)}
              </text>
            </g>
          ))}

          {labels.map((label, index) =>
            index % labelStride === 0 || index === labels.length - 1 ? (
              <text
                key={label}
                x={xFor(index)}
                y={height - 8}
                textAnchor={index === labels.length - 1 ? 'end' : 'middle'}
                className="text-caption fill-[var(--subtle)]"
              >
                {shortDay(label)}
              </text>
            ) : null,
          )}

          {series.map((s, seriesIndex) => {
            const color = s.color ?? CHART_PALETTE[seriesIndex % CHART_PALETTE.length]
            const line = s.values
              .map((value, i) => `${i === 0 ? 'M' : 'L'}${xFor(i)},${yFor(value)}`)
              .join(' ')
            return (
              <g key={s.key}>
                {s.fill && (
                  <path
                    d={`${line} L${xFor(s.values.length - 1)},${PAD.top + plotH} L${xFor(0)},${PAD.top + plotH} Z`}
                    fill={color}
                    fillOpacity={0.1}
                  />
                )}
                <path
                  d={line}
                  fill="none"
                  stroke={color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            )
          })}

          {hover !== null && (
            <g>
              <line
                x1={xFor(hover)}
                x2={xFor(hover)}
                y1={PAD.top}
                y2={PAD.top + plotH}
                stroke="var(--border-strong)"
                strokeWidth={1}
              />
              {series.map((s, seriesIndex) => (
                <circle
                  key={s.key}
                  cx={xFor(hover)}
                  cy={yFor(s.values[hover] ?? 0)}
                  r={4}
                  fill={s.color ?? CHART_PALETTE[seriesIndex % CHART_PALETTE.length]}
                  /* 2px ring in the surface colour keeps the dot legible where it
                     crosses its own line or another series. */
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              ))}
            </g>
          )}
        </svg>
      )}

      {hover !== null && width > 0 && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-border bg-raised px-3 py-2 shadow-lg"
          style={{
            left: Math.min(Math.max(8, xFor(hover) - 70), Math.max(8, width - 156)),
            top: 4,
            width: 148,
          }}
        >
          <p className="text-caption font-medium text-fg">{shortDay(labels[hover])}</p>
          {series.map((s, seriesIndex) => (
            <p key={s.key} className="text-caption mt-1 flex items-center gap-1.5 text-muted">
              <span
                className="inline-block size-2 shrink-0 rounded-full"
                style={{ background: s.color ?? CHART_PALETTE[seriesIndex % CHART_PALETTE.length] }}
              />
              {s.label}
              <span className="ml-auto font-medium text-fg tabular-nums">
                {valueFormat(s.values[hover] ?? 0)}
              </span>
            </p>
          ))}
        </div>
      )}

      {!hasData && (
        <p className="text-secondary absolute inset-0 flex items-center justify-center text-muted">
          {emptyMessage}
        </p>
      )}

      {/* Two or more series always get a legend — identity is never colour alone. */}
      {series.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-4">
          {series.map((s, seriesIndex) => (
            <span key={s.key} className="text-caption flex items-center gap-1.5 text-muted">
              <span
                className="inline-block h-0.5 w-4 rounded-full"
                style={{ background: s.color ?? CHART_PALETTE[seriesIndex % CHART_PALETTE.length] }}
              />
              {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// ── horizontal bars ─────────────────────────────────────────────

export interface BarRow {
  key: string
  label: string
  value: number
  /** Optional secondary text on the right, e.g. a percentage. */
  note?: string
  color?: string
}

/**
 * Horizontal bars for a nominal breakdown (platforms, item types, event mix).
 *
 * Nominal categories all take slot 1 — colouring each bar differently would spend the
 * identity channel re-encoding what the bar length already shows. Pass `colorByIndex`
 * only where the categories really are separate series.
 */
export function BarRows({
  rows,
  colorByIndex = false,
  valueFormat = compact,
  emptyMessage = 'Nothing to show yet.',
}: {
  rows: BarRow[]
  colorByIndex?: boolean
  valueFormat?: (value: number) => string
  emptyMessage?: string
}) {
  const max = Math.max(1, ...rows.map((row) => row.value))
  if (rows.length === 0 || rows.every((row) => row.value === 0)) {
    return <p className="text-secondary py-6 text-center text-muted">{emptyMessage}</p>
  }

  return (
    <div className="space-y-3">
      {rows.map((row, index) => (
        <div key={row.key}>
          <div className="text-secondary mb-1 flex items-baseline justify-between gap-3">
            <span className="truncate text-fg">{row.label}</span>
            <span className="shrink-0 text-muted tabular-nums">
              {valueFormat(row.value)}
              {row.note && <span className="text-caption ml-1.5 text-subtle">{row.note}</span>}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-sunken">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.max(row.value > 0 ? 2 : 0, (row.value / max) * 100)}%`,
                background:
                  row.color ?? (colorByIndex ? CHART_PALETTE[index % CHART_PALETTE.length] : CHART_PALETTE[0]),
              }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

// ── funnel ──────────────────────────────────────────────────────

/**
 * Activation funnel.
 *
 * The steps are ORDINAL — swapping two would change the meaning — so they take a
 * one-hue ramp with monotone lightness rather than five identities. The drop-off
 * percentage is printed on every step because that, not the bar length, is the number
 * somebody acts on.
 */
export function Funnel({
  steps,
}: {
  steps: { key: string; label: string; count: number; pctOfTotal: number; pctOfPrevious: number }[]
}) {
  const max = Math.max(1, ...steps.map((step) => step.count))

  return (
    <div className="space-y-2.5">
      {steps.map((step, index) => {
        // One hue, light→dark across the sequence. The alpha ramp is the ordinal
        // encoding; the label beside it is what carries the value.
        const alpha = 0.95 - index * 0.16
        const dropped = index > 0 && step.pctOfPrevious < 100
        return (
          <div key={step.key}>
            <div className="text-secondary mb-1 flex items-baseline justify-between gap-3">
              <span className="text-fg">{step.label}</span>
              <span className="shrink-0 text-muted tabular-nums">
                {step.count.toLocaleString()}
                <span className="text-caption ml-1.5 text-subtle">{step.pctOfTotal}%</span>
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-6 flex-1 overflow-hidden rounded-lg bg-sunken">
                <div
                  className="h-full rounded-lg"
                  style={{
                    width: `${Math.max(step.count > 0 ? 2 : 0, (step.count / max) * 100)}%`,
                    background: CHART_PALETTE[0],
                    opacity: Math.max(0.25, alpha),
                  }}
                />
              </div>
              <span
                className={cn(
                  'text-caption w-20 shrink-0 text-right tabular-nums',
                  dropped ? 'text-danger' : 'text-subtle',
                )}
              >
                {index === 0 ? '' : `−${Math.max(0, 100 - step.pctOfPrevious).toFixed(0)}% here`}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── cohort heatmap ──────────────────────────────────────────────

/**
 * Weekly retention cohorts.
 *
 * A single-hue alpha ramp carries magnitude; the percentage is printed in every cell,
 * which is the relief channel for the pale end of the ramp (and the reason it does not
 * need to clear a mark-contrast threshold on its own). Cells beyond a cohort's age are
 * blank, not zero — a two-week-old cohort has no week-5 number, and rendering one as 0%
 * would read as total churn.
 */
export function CohortHeatmap({
  cohorts,
  weeks,
}: {
  cohorts: { label: string; size: number; retention: { week: number; pct: number; count: number }[] }[]
  weeks: number
}) {
  const columns = useMemo(() => Array.from({ length: weeks }, (_, i) => i), [weeks])

  if (cohorts.length === 0) {
    return <p className="text-secondary py-6 text-center text-muted">No cohorts in this window yet.</p>
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-separate border-spacing-0.5">
        <thead>
          <tr>
            <th className="text-caption px-2 py-1 text-left font-medium text-subtle">Signed up</th>
            <th className="text-caption px-2 py-1 text-right font-medium text-subtle">Users</th>
            {columns.map((week) => (
              <th key={week} className="text-caption px-2 py-1 text-center font-medium text-subtle">
                W{week}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((cohort) => (
            <tr key={cohort.label}>
              <td className="text-caption px-2 py-1 whitespace-nowrap text-muted">{shortDay(cohort.label)}</td>
              <td className="text-caption px-2 py-1 text-right text-fg tabular-nums">{cohort.size}</td>
              {columns.map((week) => {
                const cell = cohort.retention.find((entry) => entry.week === week)
                if (!cell) {
                  return <td key={week} className="px-2 py-1" aria-label="not yet measurable" />
                }
                const alpha = cohort.size === 0 ? 0 : Math.min(0.95, (cell.pct / 100) * 0.9 + 0.06)
                return (
                  <td
                    key={week}
                    className="text-caption rounded px-2 py-1 text-center tabular-nums"
                    style={{
                      background: `color-mix(in oklab, ${CHART_PALETTE[0]} ${Math.round(alpha * 100)}%, transparent)`,
                      color: alpha > 0.55 ? '#fff' : 'var(--fg)',
                    }}
                    title={`${cell.count} of ${cohort.size} returned`}
                  >
                    {cohort.size === 0 ? '—' : `${Math.round(cell.pct)}%`}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Every chart is paired with one of these, so the numbers are never gated behind hover. */
export function DataTable({
  columns,
  rows,
}: {
  columns: string[]
  rows: (string | number)[][]
}) {
  return (
    <div className="max-h-64 overflow-auto rounded-lg border border-border">
      <table className="w-full">
        <thead className="sticky top-0 bg-raised">
          <tr>
            {columns.map((column) => (
              <th key={column} className="text-caption px-3 py-2 text-left font-medium text-subtle">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-t border-border">
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className={cn(
                    'text-caption px-3 py-1.5 text-fg',
                    cellIndex > 0 && 'text-right tabular-nums',
                  )}
                >
                  {typeof cell === 'number' ? cell.toLocaleString() : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Collapsible wrapper for a chart's table view. */
export function TableToggle({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="text-caption text-muted underline-offset-2 hover:text-fg hover:underline"
      >
        {open ? 'Hide table' : 'Show as table'}
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  )
}
