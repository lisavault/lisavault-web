import { useId } from 'react'

import { env } from '@/config/env'
import { cn } from '@/lib/utils'

/**
 * The brand mark.
 *
 * A shield whose inner form is a keyhole built from two offset bars — a "bit" of data
 * behind a lock. Drawn as inline SVG with `currentColor` so it inherits text colour and
 * needs no asset, no request, and no separate dark-mode version.
 *
 * The wordmark reads from env.brandName, so renaming the product renames it everywhere.
 */

export function LogoMark({ className }: { className?: string }) {
  // One gradient id per mark: a fixed id meant two marks on a page shared the FIRST one's
  // gradient — two colours would both render as one (audit 2026-12-28).
  const gradientId = `lisavault-mark-${useId().replace(/:/g, '')}`
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={cn('size-8', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.65" />
        </linearGradient>
      </defs>
      {/* shield */}
      <path
        d="M16 2.5 4.5 7.2v9.1c0 6.4 4.6 11.5 11.5 13.2 6.9-1.7 11.5-6.8 11.5-13.2V7.2L16 2.5Z"
        fill={`url(#${gradientId})`}
      />
      {/* keyhole: a filled bit above, a stem below */}
      <circle cx="16" cy="14" r="3.4" className="fill-canvas" />
      <rect x="14.3" y="16.4" width="3.4" height="6.4" rx="1.7" className="fill-canvas" />
    </svg>
  )
}

/**
 * The loading mark: the brand shield inside a spinning ring, as ONE <svg>.
 *
 * 🔴 One element on purpose, and it must stay that way. This started life as a
 * CSS-bordered <div> for the ring with a separate inline <svg> for the shield. A border
 * paints with layout; an SVG has to be rasterised — so under real network latency the
 * live landing page showed the ring **with no shield inside it**. Two elements can reach
 * the screen separately. One cannot. Do not split them again.
 *
 * Deliberately mirrors the pre-React loader in `index.html`, which cannot import this —
 * it runs before the bundle exists. Change one, change both; the handoff between them is
 * meant to be invisible.
 */
export function LoadingMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 76 76"
      fill="none"
      className={cn('size-19', className)}
      role="presentation"
    >
      <circle cx="38" cy="38" r="35" strokeWidth="3" className="stroke-border" />
      {/* A quarter arc: 55 of the ~220 circumference. `origin-center` works because an
          SVG child's transform-box is the view-box, and the circle is centred in it. */}
      <circle
        cx="38"
        cy="38"
        r="35"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="55 165"
        className="origin-center stroke-brand motion-safe:animate-spin"
      />
      <g transform="translate(22 22)">
        <path
          d="M16 2.5 4.5 7.2v9.1c0 6.4 4.6 11.5 11.5 13.2 6.9-1.7 11.5-6.8 11.5-13.2V7.2L16 2.5Z"
          className="fill-brand"
        />
        <circle cx="16" cy="14" r="3.4" className="fill-canvas" />
        <rect x="14.3" y="16.4" width="3.4" height="6.4" rx="1.7" className="fill-canvas" />
      </g>
    </svg>
  )
}

export function Logo({
  className,
  showWordmark = true,
  size = 'md',
}: {
  className?: string
  showWordmark?: boolean
  size?: 'sm' | 'md' | 'lg'
}) {
  const sizes = {
    sm: { mark: 'size-6', text: 'text-body' },
    md: { mark: 'size-8', text: 'text-lg' },
    lg: { mark: 'size-10', text: 'text-2xl' },
  }

  return (
    <span className={cn('inline-flex items-center gap-2.5 text-brand', className)}>
      <LogoMark className={sizes[size].mark} />
      {showWordmark && (
        <span className={cn('font-semibold tracking-tight text-fg', sizes[size].text)}>
          {env.brandName}
        </span>
      )}
    </span>
  )
}
