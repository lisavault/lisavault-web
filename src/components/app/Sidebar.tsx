import { useRef, useState } from 'react'
import { useDrawer, useMediaQuery } from '@/hooks/use-drawer'
import { useQuery } from '@tanstack/react-query'
import { Link, NavLink } from 'react-router-dom'
import { Building2, Gift, KeyRound, Key, ListChecks, Megaphone, Send, Settings, ShieldCheck, Sparkles, Timer, X } from 'lucide-react'

import { hasUnseenRelease, WEB_VERSION } from '@/config/releases'
import { useInvitations } from '@/hooks/use-invitations'
import { useOnboarding } from '@/components/vault/GetStarted'

import { IconButton } from '@/components/ui/button'
import { Logo } from '@/components/ui/logo'
import { cn } from '@/lib/utils'
import { teamApi } from '@/lib/api/endpoints'
import { useVaultStore } from '@/stores/vault'
import { NavCount, NavGroup, navIconClass, navItemClass } from './nav'

/**
 * The app's navigation — PLACES only: the vault, the tools beside it, settings.
 *
 * Ways of narrowing the vault (which vault, item type, folder, trash) live in the vault
 * page's own filter panel (`components/vault/VaultFilters.tsx`), the Bitwarden layout. Mixing
 * the two made the sidebar the longest thing on screen and pushed Tools below the fold
 * for anyone with a few folders.
 */

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const asideRef = useRef<HTMLElement>(null)
  useDrawer(open && !isDesktop, onClose, asideRef)
  const itemCount = useVaultStore((s) => s.ciphers.filter((c) => !c.deletedAt).length)
  const { actionable: invitationCount } = useInvitations()

  return (
    <>
      {/* Mobile scrim */}
      {open && (
        <button
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-label="Close navigation"
        />
      )}

      <aside
        ref={asideRef}
        // Below lg the closed menu is only slid off-screen — `inert` keeps Tab and screen
        // readers out of it until it is opened (audit 2026-12-28).
        inert={!isDesktop && !open}
        role={!isDesktop && open ? 'dialog' : undefined}
        aria-modal={!isDesktop && open ? true : undefined}
        aria-label={!isDesktop && open ? 'Navigation' : undefined}
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r border-border bg-surface',
          'transition-transform duration-200 lg:static lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-16 items-center justify-between px-5">
          {/* The logo is the way home — it was a bare image here, so clicking it did nothing. */}
          <Link to="/vault" onClick={onClose} aria-label="LisaVault — go to your vault" className="rounded-lg">
            <Logo size="sm" />
          </Link>
          <div className="lg:hidden">
            <IconButton label="Close navigation" onClick={onClose}>
              <X className="size-4" />
            </IconButton>
          </div>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-6" onClick={(e) => (e.target as HTMLElement).closest('a') && onClose()}>
          <NavGroup>
            {/* `end`: active on /vault whatever its filters, never on /vault/generator. */}
            <NavItem to="/vault" icon={<KeyRound className="size-4" />} count={itemCount} end>
              Vault
            </NavItem>
          </NavGroup>

          <NavGroup label="Tools">
            <NavItem to="/vault/generator" icon={<Sparkles className="size-4" />}>
              Generator
            </NavItem>
            <NavItem to="/vault/security" icon={<ShieldCheck className="size-4" />}>
              Security
            </NavItem>
            <NavItem to="/vault/authenticator" icon={<Timer className="size-4" />}>
              Authenticator
            </NavItem>
            <NavItem to="/vault/send" icon={<Send className="size-4" />}>
              Send
            </NavItem>
          </NavGroup>

          <NavGroup>
            <TeamLink />
            <NavItem to="/vault/settings" icon={<Settings className="size-4" />} count={invitationCount}>
              Settings
            </NavItem>
            <NavItem to="/vault/invite" icon={<Gift className="size-4" />}>
              Invite friends
            </NavItem>
            <WhatsNewLink />
            <GetStartedLink onNavigate={onClose} />
          </NavGroup>
        </nav>

        {/* A quiet, permanent reminder of what the product actually is. */}
        <div className="border-t border-border px-5 py-4">
          <div className="flex items-start gap-2.5 text-caption leading-relaxed text-subtle">
            <Key className="mt-0.5 size-3.5 shrink-0 text-accent" />
            <span>Everything here is encrypted on this device. We can't read any of it.</span>
          </div>
        </div>
      </aside>
    </>
  )
}

function NavItem({
  to,
  icon,
  count,
  end,
  children,
}: {
  to: string
  icon: React.ReactNode
  count?: number
  end?: boolean
  children: React.ReactNode
}) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => navItemClass(isActive)}>
      {({ isActive }) => (
        <>
          <span className={navIconClass(isActive)}>{icon}</span>
          <span className="flex-1 truncate text-left">{children}</span>
          {count !== undefined && count > 0 && <NavCount value={count} />}
        </>
      )}
    </NavLink>
  )
}

/**
 * "What's new" — opens /releases. The dot shows until this browser has seen the notes for
 * the current web version (stored locally; nothing about it is sent anywhere).
 */
function WhatsNewLink() {
  const [unseen] = useState(hasUnseenRelease)
  return (
    <Link to="/releases" className={navItemClass(false)}>
      <span className={navIconClass(false)}>
        <Megaphone className="size-4" />
      </span>
      <span className="flex-1 truncate text-left">What’s new</span>
      {unseen ? (
        <span className="size-2 rounded-full bg-brand" role="status" aria-label={`New in version ${WEB_VERSION}`} />
      ) : (
        <span className="font-mono text-caption text-subtle">v{WEB_VERSION}</span>
      )}
    </Link>
  )
}

/**
 * "Get started" — the way back to the onboarding checklist after it has been hidden.
 * Shown until every step is done, then it disappears for good.
 */
function GetStartedLink({ onNavigate }: { onNavigate: () => void }) {
  const { allDone, done, total, update } = useOnboarding()
  if (allDone) return null
  return (
    <Link
      to="/vault"
      onClick={() => {
        update({ hidden: false, collapsed: false })
        onNavigate()
      }}
      className={navItemClass(false)}
    >
      <span className={navIconClass(false)}>
        <ListChecks className="size-4" />
      </span>
      <span className="flex-1 truncate text-left">Get started</span>
      <span className="font-mono text-caption tabular-nums text-subtle" aria-label={`${done} of ${total} steps done`}>
        {done}/{total}
      </span>
    </Link>
  )
}

/**
 * Teams is a private preview (2026-12-28): the link appears only for an account on
 * the server's preview list, or one already in a team (e.g. invited by a tester). Same
 * query key as the Team page, so opening it costs no second request.
 */
function TeamLink() {
  const { data } = useQuery({ queryKey: ['team'], queryFn: teamApi.get, staleTime: 5 * 60 * 1000, retry: false })
  if (!data?.team && !data?.canCreate) return null
  return (
    <NavItem to="/vault/team" icon={<Building2 className="size-4" />}>
      Team
    </NavItem>
  )
}
