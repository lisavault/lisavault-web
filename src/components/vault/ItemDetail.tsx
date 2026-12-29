import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Pencil,
  RotateCcw,
  Share2,
  Star,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'

import { ItemIcon } from '@/components/vault/ItemIcon'
import { TotpDisplay } from '@/components/vault/TotpDisplay'
import { Button, IconButton } from '@/components/ui/button'
import { Badge, Separator } from '@/components/ui/surface'
import { ConfirmDialog, Tooltip } from '@/components/ui/overlay'
import { copySecret, copyText } from '@/lib/clipboard'
import { teamApi } from '@/lib/api/endpoints'
import { INTEGRITY_MESSAGE } from '@/lib/vault/item-integrity'
import { cn, formatDateTime, relativeTime } from '@/lib/utils'
import { CIPHER_TYPE_LABELS, CipherType, type DecryptedCipher } from '@/types/vault'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'
import { Attachments } from '@/components/vault/Attachments'
import { ShareItemDialog } from '@/components/vault/ShareItemDialog'

/**
 * Read-only view of a vault item.
 *
 * Secrets are masked until explicitly revealed, and revealing one does not persist —
 * navigate away and it re-masks. Copying is always preferred to revealing: the value
 * never has to appear on screen at all, which matters in an office or on a call.
 */
export function ItemDetail({
  cipher,
  onEdit,
  onClose,
}: {
  cipher: DecryptedCipher
  onEdit: () => void
  onClose: () => void
}) {
  const toggleFavorite = useVaultStore((s) => s.toggleFavorite)
  const deleteCipher = useVaultStore((s) => s.deleteCipher)
  const restoreCipher = useVaultStore((s) => s.restoreCipher)
  const purgeCipher = useVaultStore((s) => s.purgeCipher)
  const folders = useVaultStore((s) => s.folders)
  const collections = useVaultStore((s) => s.collections)
  const clipboardSeconds = useSessionStore((s) => s.profile?.prefs?.clipboardClearSeconds ?? 30)

  const [confirmPurge, setConfirmPurge] = useState(false)
  const [purging, setPurging] = useState(false)
  // Every action on this screen reports a failure — none of them fails silently.
  const failed = (what: string, error: unknown) =>
    toast.error(`Could not ${what}`, { description: (error as Error)?.message })
  const [showHistory, setShowHistory] = useState(false)
  const [sharing, setSharing] = useState(false)

  const { data, type } = cipher
  const folder = folders.find((f) => f.id === cipher.folderId)

  /**
   * Teams (2026-12-28). A team folder may be view-only for me: the server refuses edits,
   * so the screen does not offer them. And for team items only, opening and copying are
   * REPORTED to the team's activity log — the server cannot see a read, so the app says it.
   * 🔴 The report carries the item id and a FIXED field word, never a custom field's own
   * name (that is item content) and never a value.
   */
  const sharedIn = cipher.collectionId ? collections.find((c) => c.id === cipher.collectionId) : undefined
  const isTeamItem = sharedIn?.kind === 'team'
  const readOnly = !!sharedIn && !sharedIn.canEdit

  useEffect(() => {
    if (isTeamItem && !cipher.decryptError) void teamApi.report('item_viewed', cipher.id).catch(() => {})
  }, [cipher.id, isTeamItem, cipher.decryptError])

  const reportCopy = (label: string) => {
    if (!isTeamItem) return
    void teamApi.report('item_copied', cipher.id, copyDetail(label)).catch(() => {})
  }
  const textCopy = (value: string, label: string) => {
    reportCopy(label)
    return copyText(value, label)
  }
  const secretCopy = (value: string, label: string, seconds: number) => {
    reportCopy(label)
    return copySecret(value, label, seconds)
  }
  const history = data.login?.passwordHistory ?? []

  const handleDelete = async () => {
    try {
      await deleteCipher(cipher.id)
      toast.success('Moved to trash', { description: 'Recoverable for 30 days.' })
      onClose()
    } catch (error) {
      toast.error('Could not delete', { description: (error as Error).message })
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* header */}
      <div className="flex items-start gap-3 border-b border-border p-5">
        <div className="lg:hidden">
          <IconButton label="Back to list" onClick={onClose}>
            <ArrowLeft className="size-4" />
          </IconButton>
        </div>

        <ItemIcon cipher={cipher} className="size-11" />

        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold text-fg">{data.name || 'Untitled'}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge>{CIPHER_TYPE_LABELS[type]}</Badge>
            {folder && <Badge tone="brand">{folder.name}</Badge>}
            {cipher.deletedAt && <Badge tone="danger">In trash</Badge>}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {readOnly && <Badge>View only</Badge>}
          {!cipher.deletedAt && !readOnly && (
            <>
              <Tooltip content={cipher.favorite ? 'Remove favourite' : 'Add to favourites'}>
                <IconButton
                  label={cipher.favorite ? 'Remove favourite' : 'Add to favourites'}
                  onClick={() => { toggleFavorite(cipher.id).catch((error: unknown) => failed('update the favourite', error)) }}
                >
                  <Star className={cn('size-4', cipher.favorite && 'fill-warning text-warning')} />
                </IconButton>
              </Tooltip>
              {!cipher.decryptError && (
                <Tooltip content="Share as a link">
                  <IconButton label="Share as a link" onClick={() => setSharing(true)}>
                    <Share2 className="size-4" />
                  </IconButton>
                </Tooltip>
              )}
              <Button variant="secondary" size="sm" onClick={onEdit} icon={<Pencil className="size-3.5" />}>
                Edit
              </Button>
            </>
          )}
        </div>
      </div>

      {/* body */}
      <div className="flex-1 space-y-6 overflow-y-auto p-5">
        {cipher.integrity && (
          <div role="alert" className="flex gap-2 rounded-xl border border-warning/25 bg-warning-soft p-4 text-secondary text-fg">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <span>{INTEGRITY_MESSAGE[cipher.integrity]}</span>
          </div>
        )}
        {cipher.decryptError && (
          <div className="rounded-xl border border-danger/25 bg-danger-soft p-4 text-secondary text-danger">
            This item could not be decrypted. Its stored data may be corrupted. Nothing
            else in your vault is affected.
          </div>
        )}

        {type === CipherType.Login && data.login && (
          <Section title="Login">
            <SecretRow
              label="Username"
              value={data.login.username}
              onCopy={() => void textCopy(data.login!.username, 'Username')}
            />
            <SecretRow
              label="Password"
              value={data.login.password}
              secret
              onCopy={() =>
                void secretCopy(data.login!.password, 'Password', clipboardSeconds)
              }
            />

            {data.login.totp && (
              <Row label="One-time code">
                <TotpDisplay secret={data.login.totp} />
              </Row>
            )}

            {data.login.uris?.filter((u) => u.uri).length > 0 && (
              <Row label="Websites">
                <div className="space-y-1.5">
                  {data.login.uris
                    .filter((u) => u.uri)
                    .map((uri, index) => (
                      <div key={`${uri.uri}-${index}`} className="flex items-center gap-2">
                        <a
                          href={uri.uri.includes('://') ? uri.uri : `https://${uri.uri}`}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="inline-flex min-w-0 items-center gap-1.5 truncate text-sm text-brand hover:underline"
                        >
                          <span className="truncate">{uri.uri}</span>
                          <ExternalLink className="size-3 shrink-0" />
                        </a>
                      </div>
                    ))}
                </div>
              </Row>
            )}

            {data.login.passwordUpdatedAt && (
              <Row label="Password changed">
                <span className="text-sm text-muted">
                  {relativeTime(data.login.passwordUpdatedAt)}
                </span>
              </Row>
            )}
          </Section>
        )}

        {type === CipherType.Card && data.card && (
          <Section title="Card">
            <SecretRow label="Cardholder" value={data.card.cardholderName} onCopy={() => void textCopy(data.card!.cardholderName, 'Name')} />
            <SecretRow
              label="Number"
              value={data.card.number}
              secret
              mono
              onCopy={() => void secretCopy(data.card!.number, 'Card number', clipboardSeconds)}
            />
            <Row label="Expires">
              <span className="font-mono text-sm text-fg">
                {data.card.expMonth || '––'}/{data.card.expYear || '––'}
              </span>
            </Row>
            <SecretRow
              label="Security code"
              value={data.card.code}
              secret
              mono
              onCopy={() => void secretCopy(data.card!.code, 'Security code', clipboardSeconds)}
            />
            {data.card.brand && <Row label="Brand"><span className="text-sm text-fg">{data.card.brand}</span></Row>}
          </Section>
        )}

        {type === CipherType.Identity && data.identity && (
          <Section title="Identity">
            <SecretRow
              label="Name"
              value={[data.identity.title, data.identity.firstName, data.identity.lastName]
                .filter(Boolean)
                .join(' ')}
              onCopy={() => void textCopy(`${data.identity!.firstName} ${data.identity!.lastName}`, 'Name')}
            />
            <SecretRow label="Email" value={data.identity.email} onCopy={() => void textCopy(data.identity!.email, 'Email')} />
            <SecretRow label="Phone" value={data.identity.phone} onCopy={() => void textCopy(data.identity!.phone, 'Phone')} />
            <SecretRow label="PAN" value={data.identity.panNumber} secret mono onCopy={() => void secretCopy(data.identity!.panNumber, 'PAN', clipboardSeconds)} />
            <SecretRow label="Aadhaar" value={data.identity.aadhaarNumber} secret mono onCopy={() => void secretCopy(data.identity!.aadhaarNumber, 'Aadhaar', clipboardSeconds)} />
            <SecretRow label="Passport" value={data.identity.passportNumber} secret mono onCopy={() => void secretCopy(data.identity!.passportNumber, 'Passport', clipboardSeconds)} />
            <SecretRow
              label="Address"
              value={[
                data.identity.address1,
                data.identity.address2,
                data.identity.city,
                data.identity.state,
                data.identity.postalCode,
                data.identity.country,
              ]
                .filter(Boolean)
                .join(', ')}
              onCopy={() => void textCopy(data.identity!.address1, 'Address')}
            />
          </Section>
        )}

        {data.fields.length > 0 && (
          <Section title="Custom fields">
            {data.fields.map((field, index) => (
              <SecretRow
                key={`${field.name}-${index}`}
                label={field.name}
                value={field.value}
                secret={field.type === 'hidden'}
                onCopy={() =>
                  field.type === 'hidden'
                    ? void secretCopy(field.value, field.name, clipboardSeconds)
                    : void textCopy(field.value, field.name)
                }
              />
            ))}
          </Section>
        )}

        {data.notes && (
          <Section title="Notes">
            <div className="rounded-xl border border-border bg-raised p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-fg">
              {data.notes}
            </div>
          </Section>
        )}

        {history.length > 0 && (
          <Section
            title="Password history"
            action={
              <button
                onClick={() => setShowHistory((v) => !v)}
                className="inline-flex items-center gap-1.5 text-secondary text-brand hover:underline"
              >
                <History className="size-3.5" />
                {showHistory ? 'Hide' : `Show ${history.length}`}
              </button>
            }
          >
            {showHistory && (
              <div className="space-y-2">
                {history.map((entry, index) => (
                  <div
                    key={`${entry.changedAt}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-raised px-3 py-2"
                  >
                    <span className="truncate font-mono text-secondary text-muted">
                      {entry.password}
                    </span>
                    <span className="shrink-0 text-caption text-subtle">
                      {relativeTime(entry.changedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Section>
        )}

        {/* Files. Not shown for a trashed item — attaching to something on its way to
            deletion is a way to lose a file you just uploaded. */}
        {!cipher.deletedAt && <Attachments cipherId={cipher.id} />}

        <Separator />

        <div className="space-y-1 text-caption text-subtle">
          <div>Created {formatDateTime(cipher.createdAt)}</div>
          <div>Updated {formatDateTime(cipher.revisionDate)}</div>
        </div>
      </div>

      {/* footer actions — none for a view-only team item: the server would refuse them */}
      {readOnly ? (
        <div className="border-t border-border p-4 text-caption text-muted">
          You can view and copy this item. Ask a team admin if you need to change it.
        </div>
      ) : (
      <div className="flex items-center gap-2 border-t border-border p-4">
        {cipher.deletedAt ? (
          <>
            <Button
              variant="secondary"
              onClick={() => {
                restoreCipher(cipher.id)
                  .then(() => toast.success('Restored'))
                  .catch((error: unknown) => failed('restore this item', error))
              }}
              icon={<RotateCcw className="size-4" />}
            >
              Restore
            </Button>
            <Button variant="danger" onClick={() => setConfirmPurge(true)} icon={<Trash2 className="size-4" />}>
              Delete forever
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={handleDelete} icon={<Trash2 className="size-4" />}>
            Move to trash
          </Button>
        )}
      </div>
      )}

      <ShareItemDialog cipher={cipher} open={sharing} onOpenChange={setSharing} />

      <ConfirmDialog
        open={confirmPurge}
        onOpenChange={setConfirmPurge}
        title="Delete this item forever?"
        description="This cannot be undone. Because we can't read your vault, we have no copy to restore from."
        confirmLabel="Delete forever"
        destructive
        loading={purging}
        onConfirm={async () => {
          // Loading state + message: the dialog used to sit open on a failure (offline) and
          // could be pressed twice (audit 2026-12-28).
          if (purging) return
          setPurging(true)
          try {
            await purgeCipher(cipher.id)
            setConfirmPurge(false)
            onClose()
          } catch (error) {
            failed('delete this item', error)
          } finally {
            setPurging(false)
          }
        }}
      />
    </div>
  )
}

function Section({
  title,
  action,
  children,
}: {
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-caption font-medium tracking-wide text-subtle uppercase">{title}</h3>
        {action}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-caption text-subtle">{label}</div>
      {children}
    </div>
  )
}

/** A value row with copy, and a reveal toggle when the value is secret. */
function SecretRow({
  label,
  value,
  secret,
  mono,
  onCopy,
}: {
  label: string
  value: string
  secret?: boolean
  mono?: boolean
  onCopy: () => void
}) {
  const [revealed, setRevealed] = useState(false)
  if (!value) return null

  return (
    <div className="space-y-1">
      <div className="text-caption text-subtle">{label}</div>
      <div className="flex items-center gap-1.5">
        <div
          className={cn(
            // A revealed secret is shown IN FULL (wrapped), never cut off with "…" — reading
            // the whole value is the point of Show (audit 2026-12-28).
            'min-w-0 flex-1 text-sm text-fg',
            secret && revealed ? 'break-all' : 'truncate',
            (mono || (secret && revealed)) && 'font-mono',
          )}
        >
          {secret && !revealed ? '••••••••••••' : value}
        </div>
        {secret && (
          <IconButton
            label={revealed ? `Hide ${label}` : `Show ${label}`}
            onClick={() => setRevealed((v) => !v)}
            className="size-8"
          >
            {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
          </IconButton>
        )}
        <IconButton label={`Copy ${label}`} onClick={onCopy} className="size-8">
          <Copy className="size-3.5" />
        </IconButton>
      </div>
    </div>
  )
}

/** Fixed words for the team activity log — anything else (a custom field's name) is 'other_field'. */
const COPY_DETAILS: Record<string, string> = {
  username: 'username', password: 'password', name: 'name', 'card number': 'card_number',
  'security code': 'security_code', email: 'email', phone: 'phone', pan: 'pan',
  aadhaar: 'aadhaar', passport: 'passport', address: 'address',
}
const copyDetail = (label: string) => COPY_DETAILS[label.toLowerCase()] ?? 'other_field'
