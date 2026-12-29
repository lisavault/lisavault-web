import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Send as SendIcon, Share2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox, Select } from '@/components/ui/controls'
import { Field, Input, PasswordInput } from '@/components/ui/field'
import { Dialog } from '@/components/ui/overlay'
import { sendApi } from '@/lib/api/endpoints'
import { prepareSend, sendLink } from '@/lib/crypto'
import { SEND_DEFAULT_EXPIRY, SEND_EXPIRY_OPTIONS, SEND_VIEW_OPTIONS } from '@/lib/vault/send-options'
import { SHARE_MAX_CHARS, defaultChosen, shareFields, shareText } from '@/lib/vault/share'
import { useSessionStore } from '@/stores/session'
import type { DecryptedCipher } from '@/types/vault'

/**
 * Share a vault item as a link — a Send made from the item, so nothing is typed twice.
 *
 * The link carries a COPY of the ticked fields as they are right now. Changing the item
 * later does not change the link, and deleting the link (Send → Active Sends) does not
 * touch the item. Same encryption and the same options as any other Send.
 */
export function ShareItemDialog({
  cipher,
  open,
  onOpenChange,
}: {
  cipher: DecryptedCipher
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const vaultKey = useSessionStore((s) => s.vaultKey)
  const fields = useMemo(() => shareFields(cipher), [cipher])

  const [chosen, setChosen] = useState<Set<string>>(() => defaultChosen(fields))
  const [expiry, setExpiry] = useState(SEND_DEFAULT_EXPIRY)
  const [views, setViews] = useState('none')
  const [password, setPassword] = useState('')
  const [creating, setCreating] = useState(false)
  const [link, setLink] = useState<string | null>(null)

  // A fresh start every time it opens: yesterday's link or ticks must not carry over.
  useEffect(() => {
    if (!open) return
    setChosen(defaultChosen(fields))
    setExpiry(SEND_DEFAULT_EXPIRY)
    setViews('none')
    setPassword('')
    setLink(null)
  }, [open, fields])

  const text = shareText(cipher.data.name, fields, chosen)
  const tooLong = text.length > SHARE_MAX_CHARS
  const name = cipher.data.name || 'Untitled'

  const toggle = (id: string, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  async function create() {
    if (!vaultKey || chosen.size === 0 || tooLong) return
    setCreating(true)
    try {
      const { body, secret } = await prepareSend({ text, password: password || null, label: name, vaultKey })
      const { send } = await sendApi.create({
        ...body,
        expiresInHours: Number(expiry),
        maxViews: views === 'none' ? null : Number(views),
      })
      setLink(sendLink(window.location.origin, send.accessId, secret))
      setPassword('')
    } catch (err) {
      toast.error('Could not create the link', {
        description: err instanceof Error ? err.message : 'Please try again.',
      })
    } finally {
      setCreating(false)
    }
  }

  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Link copied', { description: 'Anyone with this link can open it until it expires.' })
    } catch {
      toast.error('Could not copy', { description: 'Your browser blocked clipboard access.' })
    }
  }

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Share “${name}” as a link`}
      description="Makes an encrypted link with a copy of what you tick. We can't read it, and the other person doesn't need an account."
      footer={
        link ? (
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => void create()}
              loading={creating}
              disabled={!vaultKey || chosen.size === 0 || tooLong}
              icon={<SendIcon className="size-4" />}
            >
              Create link
            </Button>
          </>
        )
      }
    >
      {link ? (
        <div className="space-y-3 rounded-xl border border-success/30 bg-success-soft p-4">
          <div className="flex items-center gap-2 text-secondary font-medium text-success">
            <Check className="size-4" /> Link ready
          </div>
          <Input value={link} readOnly onFocus={(e) => e.currentTarget.select()} aria-label="Share link" />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={<Copy className="size-4" />} onClick={() => void copy()}>
              Copy link
            </Button>
            {canShare && (
              <Button
                size="sm"
                variant="secondary"
                icon={<Share2 className="size-4" />}
                onClick={() => void navigator.share({ title: 'A secure message', url: link }).catch(() => {})}
              >
                Share…
              </Button>
            )}
          </div>
          <p className="text-caption text-muted">
            It holds a copy made just now — later changes to this item won't reach it. Delete it any time
            under Send → Active Sends.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="space-y-2.5">
            <div className="text-caption font-medium text-subtle">What to include</div>
            {fields.length === 0 ? (
              <p className="text-secondary text-muted">This item has nothing filled in to share.</p>
            ) : (
              fields.map((f) => (
                <Checkbox
                  key={f.id}
                  checked={chosen.has(f.id)}
                  onCheckedChange={(on) => toggle(f.id, on)}
                  label={f.label}
                  description={
                    f.id === 'totp'
                      ? 'Whoever has this key can make sign-in codes for as long as it stays the same.'
                      : f.secret
                        ? '••••••••'
                        : f.value.length > 60
                          ? `${f.value.slice(0, 60)}…`
                          : f.value
                  }
                />
              ))
            )}
            {tooLong && (
              <p className="text-secondary text-danger">
                That is too much text for one link ({SHARE_MAX_CHARS.toLocaleString('en-IN')} characters at most).
                Untick something.
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Expires after">
              <Select label="Expires after" value={expiry} onValueChange={setExpiry} options={SEND_EXPIRY_OPTIONS} className="w-full" />
            </Field>
            <Field label="Can be opened">
              <Select label="View limit" value={views} onValueChange={setViews} options={SEND_VIEW_OPTIONS} className="w-full" />
            </Field>
          </div>

          <Field label="Password (optional)" hint="Share it separately — say, on a call — not in the same message as the link.">
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
        </div>
      )}
    </Dialog>
  )
}
