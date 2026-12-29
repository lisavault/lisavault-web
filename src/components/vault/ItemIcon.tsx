import { CreditCard, Globe, StickyNote, UserRound } from 'lucide-react'

import { CipherType, primaryHost, type DecryptedCipher } from '@/types/vault'
import { cn, colorFromString, initialsOf } from '@/lib/utils'

/**
 * An item's avatar. Drawn entirely on the device — nothing is fetched.
 *
 * 🔴 Never load a website icon from anywhere. Whoever serves an icon learns which site
 * it is for, so an icon per saved login hands that party the list of sites in the vault:
 * the sites themselves, Bitwarden's icon server, or (as this component did until
 * 2026-12-14) Google's favicon service, which also redirected to gstatic.com — a hop the
 * live CSP blocked, so icons never even showed while Google still received every address.
 * LisaVault Proof (`bitsaver/lisavault-proof`) fails a run if an undeclared host appears,
 * and `vercel.json` no longer allows any third-party image host.
 *
 * Logins get a coloured monogram from the website's host, like the browser extension.
 */
export function ItemIcon({
  cipher,
  className,
}: {
  cipher: DecryptedCipher
  className?: string
}) {
  const host = cipher.type === CipherType.Login ? primaryHost(cipher) : null
  const name = cipher.data.name || 'Untitled'

  const base = cn(
    'flex shrink-0 items-center justify-center overflow-hidden rounded-lg',
    'text-caption font-semibold',
    className ?? 'size-9',
  )

  if (cipher.type === CipherType.Card) {
    return (
      <span className={cn(base, 'bg-accent-soft text-accent')}>
        <CreditCard className="size-4" />
      </span>
    )
  }
  if (cipher.type === CipherType.Identity) {
    return (
      <span className={cn(base, 'bg-brand-soft text-brand-on-soft')}>
        <UserRound className="size-4" />
      </span>
    )
  }
  if (cipher.type === CipherType.Note) {
    return (
      <span className={cn(base, 'bg-warning-soft text-warning')}>
        <StickyNote className="size-4" />
      </span>
    )
  }

  // Login: a deterministic coloured monogram (from the website if it has one).
  return (
    <span
      className={cn(base, 'text-white')}
      style={{ backgroundColor: colorFromString(name) }}
      aria-hidden
    >
      {host ? initialsOf(host) : name ? initialsOf(name) : <Globe className="size-4" />}
    </span>
  )
}
