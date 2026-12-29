import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { QrCode, Search, Timer } from 'lucide-react'

import { ImportCodesDialog } from '@/components/vault/ImportCodesDialog'
import { ItemIcon } from '@/components/vault/ItemIcon'
import { TotpDisplay } from '@/components/vault/TotpDisplay'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { Badge, Card, EmptyState } from '@/components/ui/surface'
import { env } from '@/config/env'
import { parseTotpInput } from '@/lib/crypto'
import { CipherType, cipherSubtitle } from '@/types/vault'
import { useVaultStore } from '@/stores/vault'

/**
 * The built-in authenticator.
 *
 * Every login carrying a TOTP key, in one place with live codes. Bitwarden puts this
 * behind Premium; here it's free, and it's a genuinely better deal than a standalone
 * authenticator app for most people — the seeds sit inside a vault that is already
 * encrypted, already backed up, and already recoverable if the phone goes in a river.
 *
 * The honest counterpoint, which the note at the bottom of this page makes rather than
 * hides: keeping the password and its second factor in one place means one compromise
 * instead of two. Which is exactly why 2FA on the bitsaver account itself belongs in a
 * different app.
 */
export default function AuthenticatorPage() {
  const navigate = useNavigate()
  const ciphers = useVaultStore((s) => s.ciphers)
  const [query, setQuery] = useState('')
  const [importing, setImporting] = useState(false)

  const entries = useMemo(() => {
    const withTotp = ciphers.filter(
      (cipher) =>
        !cipher.deletedAt &&
        cipher.type === CipherType.Login &&
        cipher.data.login?.totp &&
        parseTotpInput(cipher.data.login.totp),
    )

    const term = query.trim().toLowerCase()
    const filtered = term
      ? withTotp.filter((cipher) =>
          `${cipher.data.name} ${cipherSubtitle(cipher)}`.toLowerCase().includes(term),
        )
      : withTotp

    return filtered.sort((a, b) => (a.data.name || '').localeCompare(b.data.name || '', 'en'))
  }, [ciphers, query])

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-5 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-fg">Authenticator</h1>
            <Badge tone="accent">Free</Badge>
          </div>
          <p className="text-sm text-muted">
            Live two-factor codes for every login that has one stored.
          </p>
        </div>
        <Button variant="secondary" onClick={() => setImporting(true)} icon={<QrCode className="size-4" />}>
          Add from QR code
        </Button>
      </header>

      <ImportCodesDialog open={importing} onOpenChange={setImporting} />

      {entries.length > 4 && (
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter…"
          icon={<Search className="size-4" />}
          aria-label="Filter codes"
        />
      )}

      {entries.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Timer className="size-5" />}
            title={query ? 'Nothing matched' : 'No authenticator keys yet'}
            description={
              query
                ? 'Try a different search.'
                : 'Add one from its QR code, or edit any login and paste its authenticator key. The codes appear here.'
            }
            action={
              !query && (
                <Button variant="secondary" size="sm" onClick={() => setImporting(true)} icon={<QrCode className="size-4" />}>
                  Add from QR code
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {entries.map((cipher) => (
              <li key={cipher.id} className="flex items-center gap-3 p-4">
                <ItemIcon cipher={cipher} className="size-10" />

                <div className="min-w-0 flex-1">
                  <button
                    onClick={() => navigate(`/vault?item=${cipher.id}`)}
                    className="block max-w-full truncate text-left text-body font-medium text-fg hover:underline"
                  >
                    {cipher.data.name || 'Untitled'}
                  </button>
                  <div className="truncate text-caption text-subtle">
                    {cipherSubtitle(cipher) || '—'}
                  </div>
                </div>

                <TotpDisplay secret={cipher.data.login!.totp!} size="md" />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="rounded-xl border border-border bg-raised p-4 text-secondary leading-relaxed text-muted">
        <span className="font-medium text-fg">Worth knowing:</span> storing a login's
        password and its two-factor key together means a single compromise gets both.
        For most people that is still a clear win over losing access when a phone dies —
        but it's the reason two-factor on your {''}
        <span className="text-fg">{env.brandName} account itself</span> should live in a
        separate app, not here.
      </p>
    </div>
  )
}
