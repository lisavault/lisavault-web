import { useNavigate } from 'react-router-dom'
import {
  Command,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  UserRound,
} from 'lucide-react'
import { toast } from 'sonner'

import { Button, IconButton } from '@/components/ui/button'
import {
  DropdownContent,
  DropdownItem,
  DropdownLabel,
  DropdownMenu,
  DropdownSeparator,
  DropdownTrigger,
  Tooltip,
} from '@/components/ui/overlay'
import { useSessionStore } from '@/stores/session'
import { useThemeStore } from '@/stores/theme'
import { useVaultStore } from '@/stores/vault'
import { initialsOf } from '@/lib/utils'

/**
 * The top bar: the command-palette entry point, sync, theme, and the account menu.
 *
 * Lock is given its own always-visible button rather than being buried in the menu.
 * It's the action people reach for when someone walks up behind them, and it needs to
 * be one click at a predictable position.
 */
export function TopBar({
  onOpenNav,
  onOpenPalette,
}: {
  onOpenNav: () => void
  onOpenPalette: () => void
}) {
  const navigate = useNavigate()
  const profile = useSessionStore((s) => s.profile)
  const lock = useSessionStore((s) => s.lock)
  const signOut = useSessionStore((s) => s.signOut)
  const theme = useThemeStore((s) => s.theme)
  const setTheme = useThemeStore((s) => s.setTheme)
  const sync = useVaultStore((s) => s.sync)
  const loading = useVaultStore((s) => s.loading)

  const handleSync = async () => {
    try {
      await sync(true)
      toast.success('Vault up to date')
    } catch (error) {
      toast.error('Sync failed', { description: (error as Error).message })
    }
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-canvas/80 px-4 backdrop-blur-md sm:px-6">
      <div className="lg:hidden">
        <IconButton label="Open navigation" onClick={onOpenNav}>
          <Menu className="size-5" />
        </IconButton>
      </div>

      {/* Palette trigger, styled as a search field because that's what people look for. */}
      <button
        onClick={onOpenPalette}
        className="group flex h-9 max-w-md flex-1 items-center gap-2.5 rounded-xl border border-border bg-surface px-3 text-sm text-subtle transition-colors hover:border-border-strong hover:text-muted"
      >
        <Command className="size-4" />
        {/* One line, always: on a phone the full label wrapped onto two lines inside a 36px field. */}
        <span className="min-w-0 flex-1 truncate text-left whitespace-nowrap">
          <span className="sm:hidden">Search…</span>
          <span className="hidden sm:inline">Search your vault…</span>
        </span>
        <kbd className="hidden rounded-md border border-border bg-raised px-1.5 py-0.5 font-mono text-caption text-subtle sm:block">
          ⌘K
        </kbd>
      </button>

      <div className="ml-auto flex items-center gap-1">
        <Tooltip content="Sync">
          <IconButton label="Sync vault" onClick={handleSync} disabled={loading}>
            <RefreshCw className={loading ? 'size-4 animate-spin' : 'size-4'} />
          </IconButton>
        </Tooltip>

        <Tooltip content="Lock vault">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void lock('manual')}
            icon={<Lock className="size-3.5" />}
            aria-label="Lock vault"
          >
            <span className="hidden sm:inline">Lock</span>
          </Button>
        </Tooltip>

        <DropdownMenu>
          <DropdownTrigger asChild>
            <button
              className="ml-1 flex size-9 items-center justify-center rounded-full bg-brand-solid text-secondary font-semibold text-brand-fg"
              aria-label="Account menu"
            >
              {initialsOf(profile?.name || profile?.email || '?')}
            </button>
          </DropdownTrigger>

          <DropdownContent>
            <div className="px-2.5 py-2">
              <div className="truncate text-body font-medium text-fg">
                {profile?.name || 'Your account'}
              </div>
              <div className="truncate text-caption text-muted">{profile?.email}</div>
            </div>
            <DropdownSeparator />

            <DropdownItem
              icon={<UserRound className="size-4" />}
              onSelect={() => navigate('/vault/settings')}
            >
              Account
            </DropdownItem>
            <DropdownItem
              icon={<Settings className="size-4" />}
              onSelect={() => navigate('/vault/settings/preferences')}
            >
              Preferences
            </DropdownItem>

            <DropdownSeparator />
            <DropdownLabel>Theme</DropdownLabel>
            <DropdownItem
              icon={<Sun className="size-4" />}
              onSelect={() => setTheme('light')}
            >
              Light {theme === 'light' && '·'}
            </DropdownItem>
            <DropdownItem icon={<Moon className="size-4" />} onSelect={() => setTheme('dark')}>
              Dark {theme === 'dark' && '·'}
            </DropdownItem>
            <DropdownItem
              icon={<Monitor className="size-4" />}
              onSelect={() => setTheme('system')}
            >
              System {theme === 'system' && '·'}
            </DropdownItem>

            <DropdownSeparator />
            <DropdownItem
              icon={<LogOut className="size-4" />}
              destructive
              onSelect={() => void signOut()}
            >
              Sign out
            </DropdownItem>
          </DropdownContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
