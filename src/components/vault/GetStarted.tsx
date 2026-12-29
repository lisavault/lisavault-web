import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronDown, Download, HeartPulse, KeyRound, Puzzle, Sparkles, UserCheck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { env } from '@/config/env'
import { accountApi } from '@/lib/api/endpoints'
import { cn } from '@/lib/utils'
import { useSessionStore } from '@/stores/session'

/**
 * "Get started" — onboarding that ticks itself off.
 *
 * Every step is DETECTED from what the user has actually done, never self-reported — except
 * the extension, where an older sign-in may predate the label the server now puts on
 * extension sessions, so a quiet "I've already installed it" is offered as a fallback.
 *
 *   account    always done
 *   passwords  the vault holds at least one item
 *   extension  a live session labelled "LisaVault browser extension" (see server audit.service)
 *   health     the Security page has been opened on this device
 *
 * Two-step login was a step too, and was removed (2026-11-13): it is optional, and a
 * checklist that never completes for people who reasonably skip it reads as nagging.
 * Hidden checklists come back from the sidebar's "Get started" link until every step is done.
 *
 * Placement: on desktop it fills the empty detail pane ("Select an item" was the only thing
 * there); on phones it is a one-line bar at the top of the list that expands on tap.
 * Per-account state (hidden / collapsed / manual ticks) lives in localStorage — it is a
 * convenience, holds nothing sensitive, and costs no server schema change.
 */

export const EXTENSION_DEVICE_LABEL = 'LisaVault browser extension'
const stateKey = (id: string) => `lisavault.onboarding.${id}`

interface LocalState {
  hidden?: boolean
  collapsed?: boolean
  extensionDone?: boolean
  healthVisited?: boolean
  /** An import finished on this account (set by the Import screen). */
  imported?: boolean
  /** "Starting fresh" — nothing to bring over. */
  skipImport?: boolean
}

export function readOnboarding(userId: string | undefined): LocalState {
  if (!userId) return {}
  try {
    return JSON.parse(localStorage.getItem(stateKey(userId)) || '{}') as LocalState
  } catch {
    return {}
  }
}

export function writeOnboarding(userId: string | undefined, patch: Partial<LocalState>): LocalState {
  const next = { ...readOnboarding(userId), ...patch }
  if (userId) {
    try {
      localStorage.setItem(stateKey(userId), JSON.stringify(next))
    } catch {
      /* private mode — the checklist simply forgets */
    }
    // The sidebar link and the checklist live in different components; keep them in step.
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }
  return next
}

const CHANGE_EVENT = 'lisavault:onboarding'

/**
 * One source of progress for the checklist AND the sidebar's "Get started" link — so the
 * two can never disagree about how far somebody has got.
 */
export function useOnboarding() {
  const profile = useSessionStore((s) => s.profile)
  const userId = profile?.id
  const [local, setLocal] = useState<LocalState>(() => readOnboarding(userId))
  useEffect(() => {
    const sync = () => setLocal(readOnboarding(userId))
    sync()
    window.addEventListener(CHANGE_EVENT, sync)
    return () => window.removeEventListener(CHANGE_EVENT, sync)
  }, [userId])

  const sessions = useQuery({ queryKey: ['sessions'], queryFn: accountApi.sessions, staleTime: 60_000, enabled: !!userId })
  const extensionSeen = (sessions.data?.sessions ?? []).some((s) => s.deviceName === EXTENSION_DEVICE_LABEL)

  const flags = {
    account: true,
    // Ticks only when an import actually HAPPENED (or the user says they're starting fresh).
    // It used to tick on any item at all, so adding one password by hand — or the sample
    // items in a demo vault — skipped people straight past the step that matters most when
    // switching from another manager (reported 2026-11-13).
    passwords: !!local.imported || !!local.skipImport,
    extension: extensionSeen || !!local.extensionDone,
    health: !!local.healthVisited,
  }
  const total = Object.keys(flags).length
  const done = Object.values(flags).filter(Boolean).length
  return {
    profile,
    userId,
    local,
    flags,
    done,
    total,
    allDone: done === total,
    update: (patch: Partial<LocalState>) => setLocal(writeOnboarding(userId, patch)),
  }
}

interface Step {
  key: string
  title: string
  description: string
  done: boolean
  icon: React.ReactNode
  /** The step's action; `primary` is true only for the NEXT step, so one button leads. */
  action?: (primary: boolean) => React.ReactNode
  extra?: React.ReactNode
  /** Can't be done on this device (the extension, on a phone) — never highlighted as "next". */
  elsewhere?: boolean
}

/** Phones and tablets: the compact variant only renders below the `lg` breakpoint. */
const onSmallScreen = (variant: 'panel' | 'compact') => variant === 'compact'

export function GetStarted({
  variant,
  fallback = null,
}: {
  variant: 'panel' | 'compact'
  /** Kept for callers; adding by hand no longer counts as "imported". */
  onAddItem?: () => void
  /** Rendered instead once the checklist is hidden (the panel's original empty state). */
  fallback?: React.ReactNode
}) {
  const { profile, local, flags, update } = useOnboarding()

  if (!profile || local.hidden) return <>{fallback}</>

  const steps: Step[] = [
    {
      key: 'account',
      title: 'Create your account',
      description: 'Your vault is encrypted on this device with a key only you hold.',
      done: true,
      icon: <UserCheck className="size-4" />,
    },
    {
      key: 'passwords',
      title: 'Import your passwords',
      description: 'Passwords saved in Google or Chrome? Bring them all across in about a minute — or from Apple Passwords, Bitwarden, LastPass, Zoho Vault, 1Password and others.',
      done: flags.passwords,
      icon: <KeyRound className="size-4" />,
      action: (primary: boolean) => (
        <Link to="/vault/settings/import">
          <Button size="sm" variant={primary ? 'primary' : 'secondary'} icon={<Download className="size-4" />}>Import passwords</Button>
        </Link>
      ),
      extra: (
        <button
          type="button"
          onClick={() => update({ skipImport: true })}
          className="text-caption text-muted underline-offset-2 hover:text-fg hover:underline"
        >
          Starting fresh? Skip this
        </button>
      ),
    },
    {
      key: 'extension',
      title: 'Install the browser extension',
      description: onSmallScreen(variant)
        ? 'On your computer: open lisavault.com and add the extension to Chrome, Edge, Brave or Opera. It fills and saves passwords as you sign in.'
        : 'Fill passwords as you sign in, and save new ones without copying. Chrome, Edge, Brave and Opera.',
      done: flags.extension,
      icon: <Puzzle className="size-4" />,
      // A browser extension cannot be installed on a phone, so there it is never "next".
      elsewhere: onSmallScreen(variant),
      action: onSmallScreen(variant) ? undefined : (primary: boolean) => (
        <a href={env.extensionUrl} target="_blank" rel="noopener noreferrer">
          <Button size="sm" variant={primary ? 'primary' : 'secondary'} icon={<Puzzle className="size-4" />}>Add to browser</Button>
        </a>
      ),
      extra: (
        <button
          type="button"
          onClick={() => update({ extensionDone: true })}
          className="text-caption text-muted underline-offset-2 hover:text-fg hover:underline"
        >
          Already installed it
        </button>
      ),
    },
    {
      key: 'health',
      title: 'Check your password health',
      description: 'See weak, reused and breached passwords in one place, and fix the riskiest first.',
      done: flags.health,
      icon: <HeartPulse className="size-4" />,
      action: (primary: boolean) => (
        <Link to="/vault/security">
          <Button size="sm" variant={primary ? 'primary' : 'secondary'}>Run the check</Button>
        </Link>
      ),
    },
  ]

  const done = steps.filter((s) => s.done).length
  const total = steps.length
  // The step to highlight: the first one not done that can be done HERE.
  const next = steps.find((s) => !s.done && !s.elsewhere) ?? steps.find((s) => !s.done)
  const allDone = steps.every((s) => s.done)

  // ── phone: one line, expands on tap ─────────────────────────────
  if (variant === 'compact' && (local.collapsed ?? true)) {
    return (
      <button
        type="button"
        onClick={() => update({ collapsed: false })}
        className="flex w-full items-center gap-3 border-b border-border bg-brand-soft/50 px-4 py-3 text-left"
        aria-expanded={false}
      >
        <ProgressRing done={done} total={total} size={34} />
        <div className="min-w-0 flex-1">
          <p className="text-secondary font-semibold text-fg">{allDone ? 'You’re all set' : 'Get started'}</p>
          <p className="truncate text-caption text-muted">{allDone ? 'Every step is done.' : `Next: ${next?.title ?? ''}`}</p>
        </div>
        <ChevronDown className="size-4 text-muted" aria-hidden />
      </button>
    )
  }

  return (
    <section
      aria-label="Get started with LisaVault"
      className={cn(
        variant === 'panel' ? 'mx-auto w-full max-w-2xl p-6 lg:p-8' : 'border-b border-border bg-surface p-4',
      )}
    >
      <div className={cn(variant === 'panel' && 'rounded-2xl border border-border bg-surface shadow-sm')}>
        <header className={cn('flex items-center gap-4', variant === 'panel' ? 'p-6 pb-4' : 'pb-3')}>
          <ProgressRing done={done} total={total} size={variant === 'panel' ? 56 : 40} />
          <div className="min-w-0 flex-1">
            <h2 className={cn('font-semibold tracking-tight text-fg', variant === 'panel' ? 'text-xl' : 'text-body')}>
              {allDone ? 'You’re all set' : 'Get started with LisaVault'}
            </h2>
            <p className="text-secondary text-muted">
              {allDone
                ? 'Your vault is set up and protected. Nice work.'
                : `${total - done} quick step${total - done === 1 ? '' : 's'} left — about ${Math.max(1, (total - done) * 2)} minutes.`}
            </p>
          </div>
          {variant === 'compact' && (
            <button type="button" onClick={() => update({ collapsed: true })} className="text-caption text-muted hover:text-fg">
              Collapse
            </button>
          )}
        </header>

        {allDone ? (
          <div className={cn('flex flex-wrap items-center gap-3', variant === 'panel' ? 'px-6 pb-6' : '')}>
            <Sparkles className="size-5 text-brand-on-soft" aria-hidden />
            <p className="flex-1 text-secondary text-fg">Tip: press ⌘K anywhere to find any item instantly.</p>
            <Button size="sm" variant="secondary" onClick={() => update({ hidden: true })}>Hide this</Button>
          </div>
        ) : (
          <ol className={cn('divide-y divide-border', variant === 'panel' ? 'border-t border-border' : 'rounded-xl border border-border')}>
            {steps.map((step) => {
              const isNext = step === next
              const action = step.action
              return (
                <li
                  key={step.key}
                  className={cn('flex gap-3.5 px-5 py-4', isNext && 'bg-brand-soft/40')}
                  aria-current={isNext ? 'step' : undefined}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border',
                      step.done
                        ? 'border-success/30 bg-success-soft text-success'
                        : isNext
                          ? 'border-brand bg-surface text-brand-on-soft'
                          : 'border-border bg-raised text-subtle',
                    )}
                  >
                    {step.done ? <Check className="size-4" aria-label="Done" /> : step.icon}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className={cn('text-body font-medium', step.done ? 'text-muted' : 'text-fg')}>
                      {step.title}
                    </p>
                    {!step.done && <p className="text-secondary text-muted">{step.description}</p>}
                    {!step.done && (action || step.extra) && (
                      <div className="flex flex-wrap items-center gap-3 pt-2">
                        {action?.(isNext)}
                        {step.extra}
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        )}

        {!allDone && (
          <div className={cn('flex justify-center', variant === 'panel' ? 'border-t border-border px-6 py-3' : 'pt-3')}>
            <button type="button" onClick={() => update({ hidden: true })} className="text-caption text-muted hover:text-fg">
              Hide this checklist
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

/** Progress as a ring with "2/5" inside. Single series → no legend; the text carries the value. */
function ProgressRing({ done, total, size }: { done: number; total: number; size: number }) {
  const stroke = size >= 48 ? 5 : 4
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = total ? done / total : 0
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${done} of ${total} steps done`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-border" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className={cn('transition-[stroke-dashoffset] duration-500', pct === 1 ? 'stroke-success' : 'stroke-brand')}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-caption font-semibold tabular-nums text-fg">
        {done}/{total}
      </span>
    </span>
  )
}
