import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, Lock, Send as SendIcon, Share2, ShieldCheck, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button, IconButton } from '@/components/ui/button'
import { Select } from '@/components/ui/controls'
import { CodeInput, Field, Input, PasswordInput, Textarea } from '@/components/ui/field'
import { Badge, Card, CardBody, CardHeader, Spinner } from '@/components/ui/surface'
import { env } from '@/config/env'
import { ApiError } from '@/lib/api/client'
import { sendOnlyApi, sendOnlySession, type SendOnlyAccount, type SendOnlySummary } from '@/lib/api/send-only'
import { prepareSendOnly, sendLink } from '@/lib/crypto'
import { SEND_VIEW_OPTIONS } from '@/lib/vault/send-options'
import { MarketingLayout } from '@/pages/marketing/MarketingLayout'
import { useSessionStore } from '@/stores/session'

/**
 * /send — "LisaVault Send": send a password or a note by a link that deletes itself,
 * with nothing more than an email address and the code we mail to it.
 *
 * What this page is NOT: a vault. A Send-only account has no master password and holds
 * nothing but the dates and open-counts of its own Sends. The screen says so, because an
 * emailed code is a weaker sign-in than a master password and nobody should mistake one
 * for the other.
 *
 * Rules:
 *  - The text is encrypted here, before the request. The key goes into the link's
 *    #fragment and nowhere else — not to the server, not into storage.
 *  - The link is shown ONCE. Without a vault key there is nothing to keep it under, so
 *    it cannot be shown again; the screen says that before the user leaves it.
 *  - Sharing never goes through `wa.me/?text=` (that sends the key to WhatsApp's web
 *    server). Copy, or the device's own share sheet.
 */

const MAX_CHARS = 10_000
// A Send-only Send lives 7 days at most (server-enforced).
const EXPIRY_OPTIONS = [
  { value: '1', label: '1 hour' },
  { value: '24', label: '1 day' },
  { value: '168', label: '7 days' },
]

type Stage = 'loading' | 'email' | 'code' | 'hasVault' | 'compose'

function expiresIn(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now()
  if (ms <= 0) return 'expired'
  const h = Math.round(ms / 3_600_000)
  if (h < 1) return `in ${Math.max(1, Math.round(ms / 60_000))} min`
  if (h < 48) return `in ${h} h`
  return `in ${Math.round(h / 24)} days`
}

const sentAt = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function QuickSendPage() {
  const vaultStatus = useSessionStore((s) => s.status)
  const hasVaultSession = vaultStatus === 'unlocked' || vaultStatus === 'locked'

  const [stage, setStage] = useState<Stage>('loading')
  const [token, setToken] = useState<string | null>(null)
  const [account, setAccount] = useState<SendOnlyAccount | null>(null)
  const [sends, setSends] = useState<SendOnlySummary[]>([])

  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [text, setText] = useState('')
  const [expiry, setExpiry] = useState('24')
  const [views, setViews] = useState('1')
  const [password, setPassword] = useState('')
  const [created, setCreated] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const signOut = useCallback(() => {
    sendOnlySession.clear()
    setToken(null)
    setAccount(null)
    setSends([])
    setCreated(null)
    setCode('')
    setStage('email')
  }, [])

  const refresh = useCallback(
    async (activeToken: string) => {
      try {
        const [me, list] = await Promise.all([sendOnlyApi.me(activeToken), sendOnlyApi.list(activeToken)])
        setAccount(me.account)
        setSends(list.sends)
        return true
      } catch (err) {
        // 401 = expired, switched off, or the address now has a full account.
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) signOut()
        return false
      }
    },
    [signOut],
  )

  // Resume a session from an earlier visit.
  useEffect(() => {
    const saved = sendOnlySession.get()
    if (!saved) {
      setStage('email')
      return
    }
    setToken(saved)
    void refresh(saved).then((ok) => {
      if (ok) setStage('compose')
    })
  }, [refresh])

  async function requestCode() {
    setBusy(true)
    setError(null)
    try {
      await sendOnlyApi.start(email.trim())
      setCode('')
      setStage('code')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the code. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmCode() {
    setBusy(true)
    setError(null)
    try {
      const res = await sendOnlyApi.verify(email.trim(), code)
      if (res.hasVault) {
        setStage('hasVault')
        return
      }
      if (!res.token || !res.account) throw new ApiError('Could not sign in. Try again.', 0)
      sendOnlySession.set(res.token)
      setToken(res.token)
      setAccount(res.account)
      setStage('compose')
      void refresh(res.token)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not check the code. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function create() {
    if (!token || !text.trim()) return
    setBusy(true)
    setError(null)
    try {
      const { body, secret } = await prepareSendOnly({ text, password: password || null })
      const res = await sendOnlyApi.create(token, {
        ...body,
        expiresInHours: Number(expiry),
        maxViews: views === 'none' ? null : Number(views),
      })
      setCreated(sendLink(window.location.origin, res.send.accessId, secret))
      setCopied(false)
      setAccount(res.account)
      setText('')
      setPassword('')
      void refresh(token)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) signOut()
      else setError(err instanceof ApiError ? err.message : 'Could not create the link. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      toast.success('Link copied', { description: 'Paste it into WhatsApp, email or SMS.' })
    } catch {
      toast.error('Could not copy', { description: 'Select the link and copy it yourself.' })
    }
  }

  async function shareLink(link: string) {
    try {
      await navigator.share({ title: 'A secure message', url: link })
      setCopied(true)
    } catch {
      /* dismissed */
    }
  }

  async function remove(row: SendOnlySummary) {
    if (!token) return
    if (!window.confirm('Delete this Send? Its link will stop working immediately.')) return
    try {
      await sendOnlyApi.remove(token, row.id)
      setSends((current) => current.filter((s) => s.id !== row.id))
      toast.success('Send deleted')
    } catch {
      toast.error('Could not delete the Send')
    }
  }

  async function deleteAccount() {
    if (!token) return
    if (!window.confirm('Delete your Send account? Every link you have sent stops working and your email address is removed.')) return
    try {
      await sendOnlyApi.deleteAccount(token)
      signOut()
      toast.success('Your Send account was deleted')
    } catch {
      toast.error('Could not delete the account')
    }
  }

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const outOfSends = account ? account.sendsLeftToday <= 0 : false
  const signupHref = account ? `/signup?email=${encodeURIComponent(account.email)}` : '/signup'

  return (
    <MarketingLayout>
      <div className="mx-auto max-w-xl px-5 py-12 sm:py-16">
        <div className="mb-6 space-y-2 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-on-soft">
            <ShieldCheck className="size-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Send a password safely</h1>
          <p className="text-secondary text-muted">
            Don’t paste passwords into WhatsApp. Send a link that opens once and then deletes itself. It is encrypted on
            your device — {env.brandName} can’t read it.
          </p>
        </div>

        {hasVaultSession && (
          <Card className="mb-4">
            <CardBody className="flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="text-secondary text-muted">You’re signed in to your vault. Send from there to keep your links.</p>
              <Link to="/vault/send">
                <Button size="sm" variant="secondary">
                  Open Send in my vault
                </Button>
              </Link>
            </CardBody>
          </Card>
        )}

        {stage === 'loading' && (
          <div className="flex justify-center py-10">
            <Spinner label="Loading" />
          </div>
        )}

        {stage === 'email' && (
          <Card>
            <CardHeader title="First, your email" description="We send a 6-digit code to confirm it is you. No password to create." />
            <CardBody className="space-y-4">
              <Field label="Email address" error={error}>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && email.trim()) void requestCode()
                  }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoFocus
                />
              </Field>
              <Button fullWidth onClick={() => void requestCode()} loading={busy} disabled={!email.trim()}>
                Email me a code
              </Button>
              <p className="text-caption text-muted">
                Why an email? So every link belongs to a real person and can’t be used to cheat people. This is not a{' '}
                {env.brandName} vault — a vault always needs a master password.{' '}
                <Link to="/login" className="font-medium text-brand hover:underline">
                  Already have a vault? Sign in
                </Link>
              </p>
            </CardBody>
          </Card>
        )}

        {stage === 'code' && (
          <Card>
            <CardHeader title="Enter the code" description={`We sent a 6-digit code to ${email.trim()}. It works for 10 minutes.`} />
            <CardBody className="space-y-4">
              <CodeInput value={code} onChange={setCode} autoFocus disabled={busy} />
              {error && <p className="text-secondary text-danger">{error}</p>}
              <Button fullWidth onClick={() => void confirmCode()} loading={busy} disabled={code.length !== 6}>
                Continue
              </Button>
              <div className="flex justify-between text-secondary">
                <button type="button" className="font-medium text-brand hover:underline" onClick={() => { setError(null); setStage('email') }}>
                  Use a different email
                </button>
                <button type="button" className="font-medium text-brand hover:underline" onClick={() => void requestCode()} disabled={busy}>
                  Send the code again
                </button>
              </div>
            </CardBody>
          </Card>
        )}

        {stage === 'hasVault' && (
          <Card>
            <CardHeader title="You already have a vault" description={`${email.trim()} has a full ${env.brandName} account. Sign in to it and use Send there — your links are kept for you.`} />
            <CardBody className="space-y-3">
              <Link to="/login">
                <Button fullWidth>Sign in to my vault</Button>
              </Link>
              <Button fullWidth variant="ghost" onClick={() => setStage('email')}>
                Use a different email
              </Button>
            </CardBody>
          </Card>
        )}

        {stage === 'compose' && account && (
          <>
            <Card>
              <CardHeader
                title="New secure link"
                description={
                  outOfSends
                    ? 'You have used today’s 5 links.'
                    : `${account.sendsLeftToday} of ${account.dailyLimit} links left today.`
                }
              />
              <CardBody className="space-y-4">
                {created ? (
                  <div className="space-y-3 rounded-xl border border-success/30 bg-success-soft p-4">
                    <div className="flex items-center gap-2 text-secondary font-medium text-success">
                      <Check className="size-4" /> Your link is ready
                    </div>
                    <Input value={created} readOnly onFocus={(e) => e.currentTarget.select()} aria-label="Secure link" />
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" icon={<Copy className="size-4" />} onClick={() => void copyLink(created)}>
                        Copy link
                      </Button>
                      {canShare && (
                        <Button size="sm" variant="secondary" icon={<Share2 className="size-4" />} onClick={() => void shareLink(created)}>
                          Share…
                        </Button>
                      )}
                    </div>
                    <p className="text-secondary font-medium text-warning">
                      Copy it now. This link is shown only once — we don’t keep it, so we can’t show it again.
                    </p>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (copied || window.confirm('Have you copied the link? It cannot be shown again.')) setCreated(null)
                      }}
                    >
                      Send another
                    </Button>
                  </div>
                ) : outOfSends ? (
                  <div className="space-y-3">
                    <p className="text-secondary text-muted">
                      {account.nextSendAt ? `You can send again after ${sentAt(account.nextSendAt)}. ` : ''}
                      A free vault lets you send many more, keep your links, and save all your passwords.
                    </p>
                    <Link to={signupHref}>
                      <Button fullWidth>Set up my free vault</Button>
                    </Link>
                  </div>
                ) : (
                  <>
                    <Field
                      label="What do you want to send?"
                      required
                      hint={`${text.length.toLocaleString('en-IN')} / ${MAX_CHARS.toLocaleString('en-IN')} characters · text only`}
                    >
                      <Textarea
                        value={text}
                        onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
                        rows={5}
                        placeholder="Paste the password, PIN, account details or note…"
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Deletes itself after">
                        <Select label="Deletes itself after" value={expiry} onValueChange={setExpiry} options={EXPIRY_OPTIONS} className="w-full" />
                      </Field>
                      <Field label="Can be opened">
                        <Select label="View limit" value={views} onValueChange={setViews} options={SEND_VIEW_OPTIONS} className="w-full" />
                      </Field>
                    </div>

                    <Field label="Password (optional)" hint="Tell it to them on a call — not in the same chat as the link.">
                      <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
                    </Field>

                    {error && <p className="text-secondary text-danger">{error}</p>}

                    <Button fullWidth onClick={() => void create()} loading={busy} disabled={!text.trim()} icon={<SendIcon className="size-4" />}>
                      Create secure link
                    </Button>
                  </>
                )}
              </CardBody>
            </Card>

            <section className="mt-6 space-y-3">
              <h2 className="text-body font-semibold text-fg">Links you have sent</h2>
              {sends.length === 0 ? (
                <Card>
                  <CardBody className="p-4 text-secondary text-muted">
                    Nothing active. A link disappears from here once it has been opened for the last time or has expired.
                  </CardBody>
                </Card>
              ) : (
                <Card className="divide-y divide-border">
                  {sends.map((row) => (
                    <div key={row.id} className="flex items-center gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-fg">Sent {sentAt(row.createdAt)}</span>
                          {row.hasPassword && (
                            <Badge tone="neutral">
                              <Lock className="mr-1 inline size-3" />
                              Password
                            </Badge>
                          )}
                        </div>
                        <div className="text-caption text-muted">
                          Expires {expiresIn(row.expiresAt)} ·{' '}
                          {row.viewCount === 0 ? 'not opened yet' : `opened ${row.viewCount} time${row.viewCount === 1 ? '' : 's'}`}
                          {row.maxViews != null ? ` · ${row.viewsLeft} of ${row.maxViews} left` : ''}
                        </div>
                      </div>
                      <IconButton label="Delete Send" onClick={() => void remove(row)}>
                        <Trash2 className="size-4" />
                      </IconButton>
                    </div>
                  ))}
                </Card>
              )}
              <p className="text-caption text-muted">
                We show when each link was sent and opened. We never keep the link or the text, so they can’t be shown here.
              </p>
            </section>

            <div className="mt-8 rounded-2xl border border-border bg-surface p-5">
              <p className="font-medium text-fg">Keep all your passwords safe, free</p>
              <p className="mt-1 text-secondary text-muted">
                Turn this into a full {env.brandName} vault: save every password, fill them in automatically, get login
                codes, and keep your sent links. Your active links carry over.
              </p>
              <Link to={signupHref} className="mt-3 inline-block">
                <Button size="sm">Set up my free vault</Button>
              </Link>
            </div>

            <div className="mt-6 flex flex-wrap justify-between gap-2 text-caption text-muted">
              <span>Signed in as {account.email}</span>
              <span className="space-x-4">
                <button type="button" className="hover:text-fg hover:underline" onClick={signOut}>
                  Sign out
                </button>
                <button type="button" className="hover:text-danger hover:underline" onClick={() => void deleteAccount()}>
                  Delete my Send account
                </button>
              </span>
            </div>
          </>
        )}
      </div>
    </MarketingLayout>
  )
}
