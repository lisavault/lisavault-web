import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ShieldCheck, Sparkles, TrendingUp, Wrench } from 'lucide-react'

import { Badge, Card } from '@/components/ui/surface'
import { PLATFORMS, type ChangeKind, type Platform } from '@/config/release-rules'
import { markReleasesSeen, publishedReleases } from '@/config/releases'
import { cn } from '@/lib/utils'
import { MarketingLayout } from './MarketingLayout'

/**
 * /releases — what changed, per platform. One source: src/config/releases.json.
 *
 * `?platform=android` opens a tab directly. `?embed=1` drops the site nav and footer: the
 * Android app opens this page from "What's new", and Play policy forbids steering users
 * from the app to a page that sells — the marketing nav links to Pricing. The embed view
 * carries release notes and nothing else.
 *
 * Every change kind carries an icon AND a word, never colour alone.
 */

const TABS: { key: Platform | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'web', label: 'Web' },
  { key: 'android', label: 'Android' },
  { key: 'extension', label: 'Browser extension' },
]

const PLATFORM_LABEL: Record<Platform, string> = { web: 'Web', android: 'Android', extension: 'Extension' }

const KIND: Record<ChangeKind, { label: string; icon: React.ReactNode; tone: 'success' | 'accent' | 'neutral' | 'brand' }> = {
  new: { label: 'New', icon: <Sparkles className="size-3" />, tone: 'success' },
  improved: { label: 'Improved', icon: <TrendingUp className="size-3" />, tone: 'accent' },
  fixed: { label: 'Fixed', icon: <Wrench className="size-3" />, tone: 'neutral' },
  security: { label: 'Security', icon: <ShieldCheck className="size-3" />, tone: 'brand' },
}

const formatDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })

export default function ReleasesPage() {
  const [params, setParams] = useSearchParams()
  const requested = params.get('platform')
  const tab: Platform | 'all' = (PLATFORMS as readonly string[]).includes(requested ?? '') ? (requested as Platform) : 'all'
  const embed = params.get('embed') === '1'
  const releases = publishedReleases(tab === 'all' ? undefined : tab)

  useEffect(() => {
    if (tab === 'all' || tab === 'web') markReleasesSeen()
  }, [tab])

  const select = (key: Platform | 'all') => {
    const next = new URLSearchParams(params)
    if (key === 'all') next.delete('platform')
    else next.set('platform', key)
    setParams(next, { replace: true })
  }

  const body = (
    <div className="mx-auto max-w-3xl px-5 py-10 sm:py-14">
      <header className="mb-6 space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-fg">What’s new</h1>
        <p className="text-body text-muted">
          Every release of LisaVault, newest first — including security fixes.
          {tab !== 'all' && releases[0] && ` Latest ${PLATFORM_LABEL[tab]} version: ${releases[0].version}.`}
        </p>
      </header>

      {!embed && (
        <div role="tablist" aria-label="Platform" className="mb-6 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => select(t.key)}
              className={cn(
                'rounded-full border px-4 py-1.5 text-secondary font-medium transition-colors',
                tab === t.key ? 'border-brand bg-brand-soft text-fg' : 'border-border text-muted hover:text-fg',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {releases.length === 0 ? (
        <Card className="p-8 text-center text-secondary text-muted">No releases for this platform yet.</Card>
      ) : (
        <ol className="space-y-4">
          {releases.map((r) => (
            <li key={`${r.platform}-${r.version}`}>
              <Card className="p-5">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  {tab === 'all' && <Badge tone="neutral">{PLATFORM_LABEL[r.platform]}</Badge>}
                  <span className="font-mono text-secondary text-muted">v{r.version}</span>
                  <span className="text-secondary text-subtle">·</span>
                  <time dateTime={r.date} className="text-secondary text-muted">{formatDate(r.date!)}</time>
                  {r.channel === 'testing' && <Badge tone="warning">Closed testing</Badge>}
                </div>
                <h2 className="mb-3 text-lead font-semibold text-fg">{r.title}</h2>
                <ul className="space-y-2">
                  {r.changes.map((c, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="shrink-0 pt-0.5">
                        <Badge tone={KIND[c.kind].tone}>
                          <span className="inline-flex items-center gap-1">
                            {KIND[c.kind].icon}
                            {KIND[c.kind].label}
                          </span>
                        </Badge>
                      </span>
                      <span className="text-body text-fg">{c.text}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </li>
          ))}
        </ol>
      )}
    </div>
  )

  return embed ? <main className="min-h-screen bg-canvas">{body}</main> : <MarketingLayout>{body}</MarketingLayout>
}
