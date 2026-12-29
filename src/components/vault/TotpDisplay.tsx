import { useEffect, useState } from 'react'
import { Copy } from 'lucide-react'

import { copySecret } from '@/lib/clipboard'
import { formatTotpCode, generateTotp, parseTotpInput } from '@/lib/crypto'
import { cn } from '@/lib/utils'

/**
 * A live TOTP code with its countdown.
 *
 * The ring is not decoration — a six-digit code is useless without knowing whether it
 * has two seconds left, and "type it, watch it fail, retype it" is the most annoying
 * moment in every authenticator app. It turns amber in the last five seconds.
 *
 * Recomputed once a second from the wall clock rather than by stepping a counter, so it
 * stays correct through a sleeping laptop or a throttled background tab.
 */
export function TotpDisplay({
  secret,
  size = 'md',
  className,
}: {
  secret: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const [state, setState] = useState<{
    code: string
    secondsRemaining: number
    progress: number
  } | null>(null)
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    const config = parseTotpInput(secret)
    if (!config) {
      setInvalid(true)
      return
    }
    setInvalid(false)

    let active = true
    const tick = async () => {
      try {
        const next = await generateTotp(config)
        if (active) setState(next)
      } catch {
        if (active) setInvalid(true)
      }
    }

    void tick()
    const timer = setInterval(tick, 1000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [secret])

  if (invalid) {
    return <span className="text-secondary text-danger">Not a valid authenticator secret</span>
  }
  if (!state) {
    return <span className="font-mono text-muted">••• •••</span>
  }

  const urgent = state.secondsRemaining <= 5
  const sizes = {
    sm: { text: 'text-base', ring: 20, stroke: 2 },
    md: { text: 'text-xl', ring: 26, stroke: 2.5 },
    lg: { text: 'text-3xl', ring: 34, stroke: 3 },
  }[size]

  const radius = (sizes.ring - sizes.stroke) / 2
  const circumference = 2 * Math.PI * radius

  return (
    <div className={cn('flex items-center gap-3', className)}>
      <button
        type="button"
        onClick={() => void copySecret(state.code, 'One-time code', 0)}
        className="group inline-flex items-center gap-2 rounded-lg px-1 py-0.5 hover:bg-raised"
        title="Copy code"
      >
        <span
          className={cn(
            'font-mono font-semibold tabular-nums transition-colors',
            sizes.text,
            urgent ? 'text-warning' : 'text-fg',
          )}
        >
          {formatTotpCode(state.code)}
        </span>
        <Copy className="size-3.5 text-subtle opacity-0 transition-opacity group-hover:opacity-100" />
      </button>

      <span className="relative inline-flex items-center justify-center" aria-hidden>
        <svg width={sizes.ring} height={sizes.ring} className="-rotate-90">
          <circle
            cx={sizes.ring / 2}
            cy={sizes.ring / 2}
            r={radius}
            fill="none"
            strokeWidth={sizes.stroke}
            className="stroke-border"
          />
          <circle
            cx={sizes.ring / 2}
            cy={sizes.ring / 2}
            r={radius}
            fill="none"
            strokeWidth={sizes.stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * state.progress}
            className={cn('transition-all duration-1000 ease-linear', urgent ? 'stroke-warning' : 'stroke-brand')}
          />
        </svg>
      </span>

      {/* Plain text for a screen reader to find — NOT a live region: it changes every second,
          and aria-live announced "29 seconds remaining, 28…" without end (audit 2026-12-28). */}
      <span className="sr-only">{state.secondsRemaining} seconds remaining</span>
    </div>
  )
}
