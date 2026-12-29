import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, Check, Copy, Eye, Lock, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Field, PasswordInput } from '@/components/ui/field'
import { Card, CardBody, Spinner } from '@/components/ui/surface'
import { env } from '@/config/env'
import { ApiError } from '@/lib/api/client'
import { sendApi, type SendReportReason } from '@/lib/api/endpoints'
import { deriveSendKeys, openSend, parseLinkSecret } from '@/lib/crypto'
import { initialSendLang, saveSendLang, SEND_TEXT, type SendLang, type SendText } from '@/lib/send-text'
import { MarketingLayout } from '@/pages/marketing/MarketingLayout'

/**
 * The page a Send recipient lands on: /send/:accessId#<key>
 *
 * Rules this page lives under:
 *  - The key is read from `location.hash`, which the browser never sends anywhere. It is
 *    never put in state that leaves this component, never logged, never sent to the API.
 *  - On load it calls only `meta`, which counts NO view. WhatsApp, Slack and Telegram fetch
 *    links to build previews; if loading the page consumed a view, a one-view Send would be
 *    gone before the person ever saw it. The text is fetched only when someone taps Reveal.
 *  - "Doesn't exist" and "expired" are one message — telling them apart would let anyone
 *    probe which ids were ever real.
 */

type Phase =
  | { kind: 'loading' }
  | { kind: 'badLink' }
  | { kind: 'gone' }
  | { kind: 'error'; message: 'cannotReach' | 'decryptFailed' | 'openFailed' }
  | { kind: 'ready'; needsPassword: boolean; expiresAt: string; viewsLeft: number | null }
  | { kind: 'revealed'; text: string; viewsLeft: number | null; expiresAt: string; reportToken: string | null }

export default function OpenSendPage() {
  const { accessId = '' } = useParams()
  const secret = useMemo(() => parseLinkSecret(window.location.hash), [])
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const [copied, setCopied] = useState(false)
  const [lang, setLang] = useState<SendLang>(initialSendLang)
  const t = SEND_TEXT[lang]
  const chooseLang = (next: SendLang) => {
    setLang(next)
    saveSendLang(next)
  }

  useEffect(() => {
    if (!secret) {
      setPhase({ kind: 'badLink' })
      return
    }
    let cancelled = false
    sendApi
      .meta(accessId)
      .then((m) => {
        if (!cancelled) setPhase({ kind: 'ready', ...m })
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof ApiError && err.status === 404) setPhase({ kind: 'gone' })
        else setPhase({ kind: 'error', message: 'cannotReach' })
      })
    return () => {
      cancelled = true
    }
  }, [accessId, secret])

  async function reveal() {
    if (!secret || phase.kind !== 'ready') return
    if (phase.needsPassword && !password) {
      setPasswordError('passwordNeeded')
      return
    }
    setOpening(true)
    setPasswordError(null)
    try {
      const pw = phase.needsPassword ? password : null
      const { passwordHash } = await deriveSendKeys(secret, pw)
      const res = await sendApi.access(accessId, passwordHash)
      let text: string
      try {
        text = await openSend(res.data, secret, pw)
      } catch {
        setPhase({ kind: 'error', message: 'decryptFailed' })
        return
      }
      setPhase({ kind: 'revealed', text, viewsLeft: res.viewsLeft, expiresAt: res.expiresAt, reportToken: res.reportToken ?? null })
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setPasswordError('wrongPassword')
      else if (err instanceof ApiError && err.status === 404) setPhase({ kind: 'gone' })
      else if (err instanceof ApiError && err.status === 429) setPasswordError(err.message)
      else setPhase({ kind: 'error', message: 'openFailed' })
    } finally {
      setOpening(false)
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(t.copyFailed, { description: t.copyFailedHint })
    }
  }

  const expiryText = (iso: string) =>
    new Date(iso).toLocaleString(t.locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

  // Stored as a key so the message follows the language switch; a server message (429) is shown as sent.
  const passwordErrorText =
    passwordError === 'passwordNeeded' ? t.passwordNeeded : passwordError === 'wrongPassword' ? t.wrongPassword : passwordError
  const errorText = (key: 'cannotReach' | 'decryptFailed' | 'openFailed') =>
    key === 'cannotReach' ? t.cannotReach(env.brandName) : t[key]

  return (
    <MarketingLayout>
      <div className="mx-auto max-w-xl px-5 py-12 sm:py-16" lang={lang}>
        <div className="mb-4 flex justify-center gap-1" role="group" aria-label="Language / भाषा">
          {(['en', 'hi'] as const).map((code) => (
            <button
              key={code}
              type="button"
              lang={code}
              aria-pressed={lang === code}
              onClick={() => chooseLang(code)}
              className={
                lang === code
                  ? 'rounded-lg bg-brand-soft px-3 py-1.5 text-caption font-medium text-brand-on-soft'
                  : 'rounded-lg px-3 py-1.5 text-caption text-muted hover:text-fg'
              }
            >
              {code === 'en' ? 'English' : 'हिन्दी'}
            </button>
          ))}
        </div>
        <div className="mb-6 space-y-2 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-on-soft">
            <ShieldCheck className="size-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-fg">{t.title}</h1>
          <p className="text-secondary text-muted">
            {t.intro(env.brandName)}
          </p>
        </div>

        <Card>
          <CardBody className="space-y-4 p-6">
            {phase.kind === 'loading' && (
              <div className="flex justify-center py-6">
                <Spinner label={t.checking} />
              </div>
            )}

            {phase.kind === 'badLink' && (
              <Notice title={t.badLinkTitle}>{t.badLinkBody}</Notice>
            )}

            {phase.kind === 'gone' && (
              <Notice title={t.goneTitle}>{t.goneBody}</Notice>
            )}

            {phase.kind === 'error' && <Notice title={t.errorTitle}>{errorText(phase.message)}</Notice>}

            {phase.kind === 'ready' && (
              <>
                <ul className="space-y-1 text-secondary text-muted">
                  <li>{t.availableUntil(expiryText(phase.expiresAt))}</li>
                  {phase.viewsLeft != null && (
                    <li className={phase.viewsLeft === 1 ? 'font-medium text-warning' : undefined}>
                      {phase.viewsLeft === 1 ? t.lastView : t.viewsLeft(phase.viewsLeft)}
                    </li>
                  )}
                </ul>
                {phase.needsPassword && (
                  <Field label={t.passwordLabel} hint={t.passwordHint} error={passwordErrorText}>
                    <PasswordInput
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void reveal()
                      }}
                      autoComplete="off"
                      autoFocus
                    />
                  </Field>
                )}
                {!phase.needsPassword && passwordErrorText && <p className="text-secondary text-danger">{passwordErrorText}</p>}
                <Button fullWidth onClick={() => void reveal()} loading={opening} icon={phase.needsPassword ? <Lock className="size-4" /> : <Eye className="size-4" />}>
                  {t.reveal}
                </Button>
              </>
            )}

            {phase.kind === 'revealed' && (
              <>
                <pre className="max-h-96 overflow-auto rounded-xl border border-border bg-sunken p-4 font-mono text-secondary whitespace-pre-wrap break-words text-fg">
                  {phase.text}
                </pre>
                <Button fullWidth variant="secondary" onClick={() => void copy(phase.text)} icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}>
                  {copied ? t.copied : t.copy}
                </Button>
                <p className="text-caption text-muted">
                  {phase.viewsLeft === 0
                    ? t.wasLastView
                    : `${t.availableUntil(expiryText(phase.expiresAt))}${phase.viewsLeft != null ? ` · ${t.viewsLeft(phase.viewsLeft)}` : ''}`}
                </p>
                {phase.reportToken && <ReportSend reportToken={phase.reportToken} t={t} />}
              </>
            )}
          </CardBody>
        </Card>

        <div className="mt-8 rounded-2xl border border-border bg-surface p-5 text-center">
          <p className="text-secondary text-muted">
            {t.footer(env.brandName)}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-x-6 gap-y-2">
            <Link to="/send" className="text-secondary font-medium text-brand hover:underline">
              {t.sendYourOwn}
            </Link>
            <Link to="/signup" className="text-secondary font-medium text-brand hover:underline">
              {t.createAccount}
            </Link>
          </div>
        </div>
      </div>
    </MarketingLayout>
  )
}

const REPORT_REASONS: SendReportReason[] = ['scam', 'harassment', 'illegal', 'other']

/**
 * "Report this message". We cannot read a Send, so a reader telling us is the only way we
 * ever learn that one was abusive. Only the reason and an optional note are sent — never
 * the message itself, and never the link.
 */
function ReportSend({ reportToken, t }: { reportToken: string; t: SendText }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<SendReportReason>('scam')
  const [note, setNote] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')

  if (state === 'sent') {
    return <p className="text-caption text-muted">{t.reportThanks}</p>
  }
  if (!open) {
    return (
      <button type="button" className="text-caption text-muted underline hover:text-fg" onClick={() => setOpen(true)}>
        {t.reportLink}
      </button>
    )
  }

  async function submit() {
    setState('sending')
    try {
      await sendApi.report(reportToken, reason, note.trim())
      setState('sent')
    } catch {
      setState('failed')
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <div className="font-medium text-fg">{t.reportQuestion}</div>
      <div className="space-y-2">
        {REPORT_REASONS.map((value) => (
          <label key={value} className="flex items-center gap-2 text-secondary text-fg">
            <input type="radio" name="report-reason" checked={reason === value} onChange={() => setReason(value)} />
            {t.reasons[value]}
          </label>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 500))}
        rows={2}
        placeholder={t.reportNotePlaceholder}
        aria-label={t.reportNoteLabel}
        className="w-full rounded-xl border border-border bg-surface p-3 text-secondary text-fg focus:border-brand focus:outline-none"
      />
      <p className="text-caption text-muted">
        {t.reportPrivacy}
      </p>
      {state === 'failed' && <p className="text-secondary text-danger">{t.reportFailed}</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="danger" loading={state === 'sending'} onClick={() => void submit()}>
          {t.reportSend}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {t.cancel}
        </Button>
      </div>
    </div>
  )
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" />
      <div className="space-y-1">
        <div className="font-medium text-fg">{title}</div>
        <p className="text-secondary text-muted">{children}</p>
      </div>
    </div>
  )
}
