import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Lock, Send as SendIcon, Share2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button, IconButton } from '@/components/ui/button'
import { Select } from '@/components/ui/controls'
import { Field, Input, PasswordInput, Textarea } from '@/components/ui/field'
import { Badge, Card, CardBody, CardHeader, EmptyState, Spinner } from '@/components/ui/surface'
import { sendApi, type SendSummary } from '@/lib/api/endpoints'
import { decryptText, prepareSend, sendLink } from '@/lib/crypto'
import { SEND_DEFAULT_EXPIRY, SEND_EXPIRY_OPTIONS as EXPIRY_OPTIONS, SEND_VIEW_OPTIONS as VIEW_OPTIONS } from '@/lib/vault/send-options'
import { useSessionStore } from '@/stores/session'

/**
 * Send — share a password or note by link, encrypted in this browser.
 *
 * The link carries the key after `#`, which browsers never send to a server, so we store
 * text we cannot read. Free on every plan: each Send also introduces LisaVault to whoever
 * receives it.
 *
 * ⚠️ Sharing deliberately avoids `wa.me/?text=<link>`: that puts the whole link — key
 * included — into the query string of a request to WhatsApp's web server. The Share
 * button uses the OS share sheet (navigator.share), which hands the link to the app
 * locally; otherwise the user copies it.
 */

const MAX_CHARS = 10_000

interface Row extends SendSummary {
  label: string
}

function expiresIn(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now()
  if (ms <= 0) return 'expired'
  const h = Math.round(ms / 3_600_000)
  if (h < 1) return `in ${Math.max(1, Math.round(ms / 60_000))} min`
  if (h < 48) return `in ${h} h`
  return `in ${Math.round(h / 24)} days`
}

export default function SendPage() {
  const vaultKey = useSessionStore((s) => s.vaultKey)

  const [label, setLabel] = useState('')
  const [text, setText] = useState('')
  const [expiry, setExpiry] = useState(SEND_DEFAULT_EXPIRY)
  const [views, setViews] = useState('none')
  const [password, setPassword] = useState('')
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<string | null>(null)

  const [rows, setRows] = useState<Row[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!vaultKey) return
    setLoadError(null)
    try {
      const { sends } = await sendApi.list()
      const out: Row[] = []
      for (const s of sends) {
        let name = s.key ? 'Untitled Send' : 'Sent before you set up your vault'
        if (s.name) {
          try {
            name = await decryptText(s.name, vaultKey)
          } catch {
            name = 'Unreadable label'
          }
        }
        out.push({ ...s, label: name })
      }
      setRows(out)
    } catch {
      setRows([])
      setLoadError('Could not load your Sends. Try again in a moment.')
    }
  }, [vaultKey])

  useEffect(() => {
    void load()
  }, [load])

  async function create() {
    if (!vaultKey || !text.trim()) return
    setCreating(true)
    try {
      const { body, secret } = await prepareSend({ text, password: password || null, label, vaultKey })
      const { send } = await sendApi.create({
        ...body,
        expiresInHours: Number(expiry),
        maxViews: views === 'none' ? null : Number(views),
      })
      setCreated(sendLink(window.location.origin, send.accessId, secret))
      setText('')
      setLabel('')
      setPassword('')
      void load()
    } catch (err) {
      toast.error('Could not create the Send', {
        description: err instanceof Error ? err.message : 'Please try again.',
      })
    } finally {
      setCreating(false)
    }
  }

  async function linkFor(row: SendSummary): Promise<string | null> {
    // Made before this address had a vault: the link was shown once and never kept.
    if (!vaultKey || !row.key) return null
    try {
      return sendLink(window.location.origin, row.accessId, await decryptText(row.key, vaultKey))
    } catch {
      toast.error('Could not rebuild this link')
      return null
    }
  }

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Link copied', { description: 'Anyone with this link can open it until it expires.' })
    } catch {
      toast.error('Could not copy', { description: 'Your browser blocked clipboard access.' })
    }
  }

  async function shareLink(link: string) {
    try {
      await navigator.share({ title: 'A secure message', url: link })
    } catch {
      /* dismissed — nothing to do */
    }
  }

  async function remove(row: Row) {
    if (!window.confirm(`Delete "${row.label}"? The link will stop working immediately.`)) return
    try {
      await sendApi.remove(row.id)
      setRows((current) => (current ?? []).filter((r) => r.id !== row.id))
      toast.success('Send deleted')
    } catch {
      toast.error('Could not delete the Send')
    }
  }

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-5 sm:p-8">
      <header className="space-y-1">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Send</h1>
          <Badge tone="accent">Free</Badge>
        </div>
        <p className="text-sm text-muted">
          Share a password or note by link. It’s encrypted in your browser — we can’t read it,
          and the person you send it to doesn’t need an account.
        </p>
      </header>

      <Card>
        <CardHeader title="New Send" description="The key travels inside the link, so treat the link like the secret itself." />
        <CardBody className="space-y-4">
          <Field label="Label" hint="Only you see this, in your list below.">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Wi-Fi for Rahul" maxLength={80} />
          </Field>

          <Field
            label="Text to send"
            required
            hint={`${text.length.toLocaleString('en-IN')} / ${MAX_CHARS.toLocaleString('en-IN')} characters`}
          >
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
              rows={5}
              placeholder="Paste the password, account details or note…"
              spellCheck={false}
              autoComplete="off"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Expires after">
              <Select label="Expires after" value={expiry} onValueChange={setExpiry} options={EXPIRY_OPTIONS} className="w-full" />
            </Field>
            <Field label="Can be opened">
              <Select label="View limit" value={views} onValueChange={setViews} options={VIEW_OPTIONS} className="w-full" />
            </Field>
          </div>

          <Field label="Password (optional)" hint="Share it separately — say, on a call — not in the same message as the link.">
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>

          <Button onClick={() => void create()} loading={creating} disabled={!text.trim() || !vaultKey} icon={<SendIcon className="size-4" />}>
            Create link
          </Button>

          {created && (
            <div className="space-y-2 rounded-xl border border-success/30 bg-success-soft p-4">
              <div className="flex items-center gap-2 text-secondary font-medium text-success">
                <Check className="size-4" /> Link ready
              </div>
              <Input value={created} readOnly onFocus={(e) => e.currentTarget.select()} aria-label="Send link" />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" icon={<Copy className="size-4" />} onClick={() => void copyLink(created)}>
                  Copy link
                </Button>
                {canShare && (
                  <Button size="sm" variant="secondary" icon={<Share2 className="size-4" />} onClick={() => void shareLink(created)}>
                    Share…
                  </Button>
                )}
              </div>
              <p className="text-caption text-muted">
                Anyone with this link can open it until it expires. You can copy it again from the list below.
              </p>
            </div>
          )}
        </CardBody>
      </Card>

      <section className="space-y-3">
        <h2 className="text-body font-semibold text-fg">Active Sends</h2>
        {rows === null ? (
          <div className="flex justify-center py-10">
            <Spinner label="Loading Sends" />
          </div>
        ) : loadError ? (
          <Card>
            <CardBody className="text-sm text-danger">{loadError}</CardBody>
          </Card>
        ) : rows.length === 0 ? (
          <Card>
            <EmptyState
              icon={<SendIcon className="size-5" />}
              title="No active Sends"
              description="Sends delete themselves when they expire or run out of views."
            />
          </Card>
        ) : (
          <Card className="divide-y divide-border">
            {rows.map((row) => (
              <div key={row.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-fg">{row.label}</span>
                    {row.hasPassword && (
                      <Badge tone="neutral">
                        <Lock className="mr-1 inline size-3" />
                        Password
                      </Badge>
                    )}
                  </div>
                  <div className="text-caption text-muted">
                    Expires {expiresIn(row.expiresAt)} ·{' '}
                    {row.maxViews == null
                      ? `opened ${row.viewCount} time${row.viewCount === 1 ? '' : 's'}`
                      : `${row.viewsLeft} of ${row.maxViews} view${row.maxViews === 1 ? '' : 's'} left`}
                  </div>
                </div>
                {row.key ? (
                  <IconButton
                    label="Copy link"
                    onClick={async () => {
                      const link = await linkFor(row)
                      if (link) await copyLink(link)
                    }}
                  >
                    <Copy className="size-4" />
                  </IconButton>
                ) : (
                  <span className="text-caption text-muted">Link not kept</span>
                )}
                <IconButton label="Delete Send" onClick={() => void remove(row)}>
                  <Trash2 className="size-4" />
                </IconButton>
              </div>
            ))}
          </Card>
        )}
      </section>
    </div>
  )
}
