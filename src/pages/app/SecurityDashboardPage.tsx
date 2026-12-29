import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react'

import { ItemIcon } from '@/components/vault/ItemIcon'
import { Button } from '@/components/ui/button'
import { Badge, Card, CardBody, CardHeader, EmptyState, Spinner } from '@/components/ui/surface'
import { formatBreachCount } from '@/lib/security/breach'
import { analyzeVaultHealth, ISSUE_COPY, type HealthReport, type IssueKind } from '@/lib/security/health'
import { cn, relativeTime } from '@/lib/utils'
import { primaryHost } from '@/types/vault'
import { useVaultStore } from '@/stores/vault'
import { useSessionStore } from '@/stores/session'
import { writeOnboarding } from '@/components/vault/GetStarted'

/**
 * The security dashboard.
 *
 * Bitwarden charges for this. It is free here, and it is the screen most likely to make
 * someone glad they switched: it turns "I probably reuse passwords" into a specific,
 * ordered list of accounts to fix.
 *
 * Every check runs locally on the decrypted vault. The breach lookup is k-anonymous
 * (see lib/security/breach.ts) — no password, and no full hash, ever leaves the device.
 */

const ISSUE_ORDER: IssueKind[] = ['breached', 'reused', 'weak', 'old', 'noTotp', 'unsecuredUri']

export default function SecurityDashboardPage() {
  const navigate = useNavigate()
  const ciphers = useVaultStore((s) => s.ciphers)
  const userId = useSessionStore((s) => s.profile?.id)

  // Opening this page completes the "check your password health" onboarding step.
  useEffect(() => {
    writeOnboarding(userId, { healthVisited: true })
  }, [userId])

  const [report, setReport] = useState<HealthReport | null>(null)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)

  const run = async () => {
    setRunning(true)
    setProgress(null)
    try {
      const result = await analyzeVaultHealth(ciphers, {
        onProgress: (done, total) => setProgress({ done, total }),
      })
      setReport(result)
    } finally {
      setRunning(false)
      setProgress(null)
    }
  }

  // Run once when the vault is available. Re-running is manual — it makes hundreds of
  // network calls, and silently repeating that on every render would be rude.
  useEffect(() => {
    if (ciphers.length && !report && !running) void run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ciphers.length])

  if (!ciphers.length) {
    return (
      <div className="p-8">
        <EmptyState
          icon={<ShieldCheck className="size-5" />}
          title="Nothing to check yet"
          description="Add a few logins and this will tell you which ones need attention."
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-5 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Security</h1>
          <p className="text-sm text-muted">
            Checked entirely on this device. Nothing about your passwords is uploaded.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={run}
          loading={running}
          icon={<RefreshCw className="size-4" />}
        >
          Re-check
        </Button>
      </header>

      {running && !report && (
        <Card>
          <CardBody className="space-y-3 py-10">
            <Spinner label={progress ? `Checking ${progress.done} of ${progress.total} passwords…` : 'Analysing your vault…'} />
            {progress && (
              <div className="mx-auto h-1 w-full max-w-xs overflow-hidden rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-brand transition-all"
                  style={{ width: `${(progress.done / progress.total) * 100}%` }}
                />
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {report && (
        <>
          <ScoreCard report={report} />

          {report.breachCheckFailed && (
            <div className="flex items-start gap-3 rounded-xl border border-warning/25 bg-warning-soft p-4">
              <WifiOff className="mt-0.5 size-4 shrink-0 text-warning" />
              <p className="text-secondary leading-relaxed text-muted">
                The breach check couldn't reach Have I Been Pwned, so some passwords
                weren't checked. They aren't confirmed safe — just unchecked. Try again
                when you're back online.
              </p>
            </div>
          )}

          {report.issues.length === 0 ? (
            <Card>
              <CardBody>
                <EmptyState
                  icon={<ShieldCheck className="size-5 text-success" />}
                  title="Nothing needs attention"
                  description="No breached, reused or weak passwords. Genuinely well done — that's rarer than it should be."
                />
              </CardBody>
            </Card>
          ) : (
            ISSUE_ORDER.map((kind) => {
              const issues = report.byKind[kind]
              if (!issues.length) return null
              const copy = ISSUE_COPY[kind]

              return (
                <Card key={kind}>
                  <CardHeader
                    title={
                      <span className="flex items-center gap-2">
                        {copy.title}
                        <Badge tone={copy.tone === 'danger' ? 'danger' : copy.tone === 'warning' ? 'warning' : 'neutral'}>
                          {issues.length}
                        </Badge>
                      </span>
                    }
                    description={copy.description}
                  />
                  <CardBody className="pt-4">
                    <ul className="divide-y divide-border">
                      {issues.slice(0, 25).map((issue) => {
                        const host = primaryHost(issue.cipher)
                        return (
                          <li
                            key={`${kind}-${issue.cipher.id}`}
                            className="flex items-center gap-3 py-2.5"
                          >
                            <ItemIcon cipher={issue.cipher} className="size-8" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm text-fg">
                                {issue.cipher.data.name || 'Untitled'}
                              </div>
                              <div className="truncate text-caption text-subtle">
                                {kind === 'breached' && `Seen ${formatBreachCount(issue.detail)} times in breaches`}
                                {kind === 'reused' && `Shared with ${issue.detail - 1} other item${issue.detail === 2 ? '' : 's'}`}
                                {kind === 'old' && `Last changed ${Math.floor(issue.detail / 30)} months ago`}
                                {(kind === 'weak' || kind === 'noTotp' || kind === 'unsecuredUri') &&
                                  (issue.cipher.data.login?.username || '—')}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {host && (
                                <a
                                  href={`https://${host}`}
                                  target="_blank"
                                  rel="noreferrer noopener"
                                  className="hidden items-center gap-1 rounded-lg px-2 py-1 text-caption text-muted hover:bg-raised hover:text-fg sm:flex"
                                  title={`Open ${host}`}
                                >
                                  Open site
                                  <ExternalLink className="size-3" />
                                </a>
                              )}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => navigate(`/vault?item=${issue.cipher.id}`)}
                              >
                                Fix
                              </Button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                    {issues.length > 25 && (
                      <p className="pt-3 text-caption text-subtle">
                        Showing the first 25 of {issues.length}.
                      </p>
                    )}
                  </CardBody>
                </Card>
              )
            })
          )}

          <p className="text-center text-caption text-subtle">
            Last checked {relativeTime(report.checkedAt)} · {report.totalLogins} logins
          </p>
        </>
      )}
    </div>
  )
}

function ScoreCard({ report }: { report: HealthReport }) {
  const tone =
    report.score >= 80 ? 'success' : report.score >= 55 ? 'warning' : 'danger'

  const ring = { success: 'stroke-success', warning: 'stroke-warning', danger: 'stroke-danger' }[tone]
  const text = { success: 'text-success', warning: 'text-warning', danger: 'text-danger' }[tone]

  const radius = 52
  const circumference = 2 * Math.PI * radius

  const urgent = report.byKind.breached.length + report.byKind.reused.length

  return (
    <Card>
      <CardBody className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
        <div className="relative shrink-0">
          <svg width={128} height={128} className="-rotate-90">
            <circle cx={64} cy={64} r={radius} fill="none" strokeWidth={10} className="stroke-border" />
            <circle
              cx={64}
              cy={64}
              r={radius}
              fill="none"
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - report.score / 100)}
              className={cn('transition-all duration-1000', ring)}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className={cn('text-3xl font-semibold tabular-nums', text)}>{report.score}</span>
            <span className="text-caption tracking-wide text-subtle uppercase">Grade {report.grade}</span>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-2 text-center sm:text-left">
          <h2 className="text-lg font-semibold text-fg">
            {report.score >= 90
              ? 'Your vault is in great shape'
              : report.score >= 70
                ? 'Mostly healthy, with a few things to fix'
                : urgent > 0
                  ? `${urgent} password${urgent === 1 ? '' : 's'} need attention now`
                  : 'Worth a clean-up'}
          </h2>
          <p className="text-sm leading-relaxed text-muted">
            {urgent > 0 ? (
              <>
                Start with anything breached or reused — those are the ones attackers
                actually try. The rest can wait.
              </>
            ) : (
              <>
                Scored across {report.totalLogins} login
                {report.totalLogins === 1 ? '' : 's'} on breaches, reuse and strength.
              </>
            )}
          </p>

          <div className="flex flex-wrap justify-center gap-1.5 pt-1 sm:justify-start">
            {report.byKind.breached.length > 0 && (
              <Badge tone="danger" icon={<AlertTriangle className="size-3" />}>
                {report.byKind.breached.length} breached
              </Badge>
            )}
            {report.byKind.reused.length > 0 && (
              <Badge tone="danger" icon={<Copy className="size-3" />}>
                {report.byKind.reused.length} reused
              </Badge>
            )}
            {report.byKind.weak.length > 0 && (
              <Badge tone="warning">{report.byKind.weak.length} weak</Badge>
            )}
            {report.byKind.old.length > 0 && (
              <Badge>{report.byKind.old.length} over a year old</Badge>
            )}
          </div>
        </div>
      </CardBody>
    </Card>
  )
}
