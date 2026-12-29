import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Command } from 'cmdk'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { VisuallyHidden } from '@radix-ui/react-visually-hidden'
import {
  Copy,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  User,
} from 'lucide-react'

import { ItemIcon } from '@/components/vault/ItemIcon'
import { copySecret, copyText } from '@/lib/clipboard'
import { CipherType, cipherSubtitle } from '@/types/vault'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'

/**
 * ⌘K command palette.
 *
 * Search every item and act on it without leaving the keyboard — the single biggest
 * everyday advantage over Bitwarden's web vault, where copying a password is four
 * clicks and a scroll.
 *
 * Search runs over the already-decrypted in-memory vault, so it is instant and no
 * query ever reaches a server. That is worth stating: with a server-side search, your
 * provider learns which accounts you look up and when.
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const ciphers = useVaultStore((s) => s.ciphers)
  const lock = useSessionStore((s) => s.lock)
  const clipboardSeconds = useSessionStore((s) => s.profile?.prefs?.clipboardClearSeconds ?? 30)

  const items = useMemo(() => ciphers.filter((c) => !c.deletedAt).slice(0, 300), [ciphers])

  const run = (action: () => void) => {
    onOpenChange(false)
    // Let the dialog close before navigating, so focus lands correctly.
    setTimeout(action, 0)
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
        <DialogPrimitive.Content className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl shadow-black/40">
          <VisuallyHidden>
            <DialogPrimitive.Title>Search your vault</DialogPrimitive.Title>
          </VisuallyHidden>

          <Command
            // cmdk's own fuzzy filter, over decrypted names and usernames.
            filter={(value, search) =>
              value.toLowerCase().includes(search.toLowerCase()) ? 1 : 0
            }
            loop
          >
            <div className="flex items-center gap-3 border-b border-border px-4">
              <Search className="size-4 shrink-0 text-subtle" />
              <Command.Input
                autoFocus
                placeholder="Search items, or jump to a tool…"
                className="h-14 flex-1 bg-transparent text-body text-fg placeholder:text-subtle focus:outline-none"
              />
              <kbd className="rounded-md border border-border bg-raised px-1.5 py-0.5 font-mono text-caption text-subtle">
                esc
              </kbd>
            </div>

            <Command.List className="max-h-[55vh] overflow-y-auto p-2">
              <Command.Empty className="py-10 text-center text-sm text-muted">
                Nothing matched.
              </Command.Empty>

              <Command.Group
                heading="Items"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-caption [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-subtle [&_[cmdk-group-heading]]:uppercase"
              >
                {items.map((cipher) => (
                  <Command.Item
                    key={cipher.id}
                    value={`${cipher.data.name} ${cipherSubtitle(cipher)}`}
                    onSelect={() => run(() => navigate(`/vault?item=${cipher.id}`))}
                    className="group flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm data-[selected=true]:bg-raised"
                  >
                    <ItemIcon cipher={cipher} className="size-8" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-fg">{cipher.data.name || 'Untitled'}</span>
                      <span className="block truncate text-caption text-subtle">
                        {cipherSubtitle(cipher)}
                      </span>
                    </span>

                    {/* Copy without opening the item — the fast path people actually want. */}
                    {cipher.type === CipherType.Login && cipher.data.login?.password && (
                      <span className="hidden items-center gap-1 group-data-[selected=true]:flex">
                        <PaletteAction
                          label="Copy username"
                          icon={<User className="size-3.5" />}
                          onClick={() =>
                            run(() => void copyText(cipher.data.login!.username, 'Username'))
                          }
                        />
                        <PaletteAction
                          label="Copy password"
                          icon={<Copy className="size-3.5" />}
                          onClick={() =>
                            run(() =>
                              void copySecret(
                                cipher.data.login!.password,
                                'Password',
                                clipboardSeconds,
                              ),
                            )
                          }
                        />
                      </span>
                    )}
                  </Command.Item>
                ))}
              </Command.Group>

              <Command.Group
                heading="Go to"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-caption [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-subtle [&_[cmdk-group-heading]]:uppercase"
              >
                <PaletteLink
                  icon={<Sparkles className="size-4" />}
                  label="Password generator"
                  onSelect={() => run(() => navigate('/vault/generator'))}
                />
                <PaletteLink
                  icon={<ShieldCheck className="size-4" />}
                  label="Security dashboard"
                  onSelect={() => run(() => navigate('/vault/security'))}
                />
                <PaletteLink
                  icon={<Timer className="size-4" />}
                  label="Authenticator codes"
                  onSelect={() => run(() => navigate('/vault/authenticator'))}
                />
                <PaletteLink
                  icon={<KeyRound className="size-4" />}
                  label="Settings"
                  onSelect={() => run(() => navigate('/vault/settings'))}
                />
                <PaletteLink
                  icon={<Lock className="size-4" />}
                  label="Lock vault"
                  onSelect={() => run(() => void lock('manual'))}
                />
              </Command.Group>
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function PaletteLink({
  icon,
  label,
  onSelect,
}: {
  icon: React.ReactNode
  label: string
  onSelect: () => void
}) {
  return (
    <Command.Item
      value={label}
      onSelect={onSelect}
      className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-fg data-[selected=true]:bg-raised"
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-raised text-subtle">
        {icon}
      </span>
      {label}
    </Command.Item>
  )
}

function PaletteAction({
  label,
  icon,
  onClick,
}: {
  label: string
  icon: React.ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className="flex size-7 items-center justify-center rounded-md text-subtle hover:bg-surface hover:text-fg"
    >
      {icon}
    </button>
  )
}
