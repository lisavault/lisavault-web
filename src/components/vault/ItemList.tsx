import { AlertTriangle, Copy, Star, User } from 'lucide-react'
import { toast } from 'sonner'

import { ItemIcon } from '@/components/vault/ItemIcon'
import { Badge } from '@/components/ui/surface'
import { copySecret, copyText } from '@/lib/clipboard'
import { cn, relativeTime } from '@/lib/utils'
import { CipherType, cipherSubtitle, type DecryptedCipher } from '@/types/vault'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'

/**
 * The item list.
 *
 * Copy-username and copy-password sit on the row itself, revealed on hover and always
 * present for keyboard users. Copying a password is the single most common thing anyone
 * does in a password manager; making it a one-click action from the list, rather than
 * open → find field → click, is most of the day-to-day quality difference.
 */
export function ItemList({
  ciphers,
  selectedId,
  onSelect,
}: {
  ciphers: DecryptedCipher[]
  selectedId: string | null
  onSelect: (cipher: DecryptedCipher) => void
}) {
  const toggleFavorite = useVaultStore((s) => s.toggleFavorite)
  const clipboardSeconds = useSessionStore((s) => s.profile?.prefs?.clipboardClearSeconds ?? 30)

  return (
    <ul className="divide-y divide-border">
      {ciphers.map((cipher) => {
        const selected = cipher.id === selectedId
        const login = cipher.type === CipherType.Login ? cipher.data.login : undefined

        return (
          // `content-visibility: auto` lets the browser skip laying out rows that are off screen —
          // the cheap half of keeping a 5–10k item vault smooth (audit 2026-12-28).
          <li key={cipher.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_64px]">
            {/*
              The row is a plain container: its main area is a real <button>, and the copy /
              favourite buttons sit BESIDE it, not inside it. A div role="button" with buttons
              nested in it was unreliable for screen readers (audit 2026-12-28).
            */}
            <div
              className={cn(
                'group flex w-full items-center gap-3 px-4 py-3 transition-colors',
                selected ? 'bg-brand-soft/60' : 'hover:bg-raised',
              )}
            >
            <button
              type="button"
              aria-current={selected ? 'true' : undefined}
              onClick={() => onSelect(cipher)}
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg text-left"
            >
              <ItemIcon cipher={cipher} />

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-body font-medium text-fg">
                    {cipher.data.name || 'Untitled'}
                  </span>
                  {cipher.favorite && (
                    <Star className="size-3 shrink-0 fill-warning text-warning" aria-label="Favourite" />
                  )}
                  {cipher.decryptError && (
                    <Badge tone="danger" icon={<AlertTriangle className="size-3" />}>
                      Corrupted
                    </Badge>
                  )}
                  {cipher.integrity && !cipher.decryptError && (
                    <Badge tone="warning" icon={<AlertTriangle className="size-3" />}>
                      Check this item
                    </Badge>
                  )}
                </div>
                <div className="truncate text-secondary text-subtle">
                  {cipherSubtitle(cipher) || '—'}
                </div>
              </div>
            </button>

              {cipher.deletedAt ? (
                <span className="shrink-0 text-caption text-subtle">
                  Deleted {relativeTime(cipher.deletedAt)}
                </span>
              ) : (
                // On a touch screen there is no hover: invisible-but-tappable copy buttons copied
                // a password when someone meant to open the item (audit 2026-12-28) — show them.
                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                  {login?.username && (
                    <RowAction
                      label="Copy username"
                      onClick={() => void copyText(login.username, 'Username')}
                    >
                      <User className="size-3.5" />
                    </RowAction>
                  )}
                  {login?.password && (
                    <RowAction
                      label="Copy password"
                      onClick={() =>
                        void copySecret(login.password, 'Password', clipboardSeconds)
                      }
                    >
                      <Copy className="size-3.5" />
                    </RowAction>
                  )}
                  <RowAction
                    label={cipher.favorite ? 'Remove favourite' : 'Add to favourites'}
                    onClick={() => {
                      toggleFavorite(cipher.id).catch((error: unknown) =>
                        toast.error('Could not update favourite', { description: (error as Error).message }))
                    }}
                  >
                    <Star
                      className={cn(
                        'size-3.5',
                        cipher.favorite && 'fill-warning text-warning',
                      )}
                    />
                  </RowAction>
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function RowAction({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        // The row itself is clickable — don't open the item when copying from it.
        event.stopPropagation()
        onClick()
      }}
      className="flex size-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-surface hover:text-fg"
    >
      {children}
    </button>
  )
}
