import { useEffect } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Activity, Flag, LifeBuoy, LogOut, ShieldCheck, Users, Settings2, LayoutDashboard } from 'lucide-react'

import { env } from '@/config/env'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/surface'
import { IconButton } from '@/components/ui/button'
import { useAdminSessionStore } from '@/stores/admin-session'

/**
 * Console chrome.
 *
 * Visually distinct from the vault app on purpose — a narrower sidebar, a persistent
 * role badge, and the operator's address always on screen. An operator with two tabs
 * open should never have to work out which one they are typing into.
 */

const NAV = [
  { to: '/admin', end: true, label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/users', end: false, label: 'Accounts', icon: Users },
  { to: '/admin/engagement', end: false, label: 'Engagement', icon: Activity },
  { to: '/admin/support', end: false, label: 'Support', icon: LifeBuoy },
  { to: '/admin/reports', end: false, label: 'Reports', icon: Flag },
  { to: '/admin/security', end: false, label: 'Security', icon: ShieldCheck },
  { to: '/admin/settings', end: false, label: 'Settings', icon: Settings2 },
]

export default function AdminShell() {
  const admin = useAdminSessionStore((state) => state.admin)
  const signOut = useAdminSessionStore((state) => state.signOut)
  const navigate = useNavigate()

  // The console must never be indexed, and it must never leak a path to a referrer.
  // index.html cannot know which route is mounted, so the tags are set here and torn
  // down on the way out.
  useEffect(() => {
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex, nofollow, noarchive'
    const referrer = document.createElement('meta')
    referrer.name = 'referrer'
    referrer.content = 'no-referrer'
    document.head.append(robots, referrer)
    const previousTitle = document.title
    document.title = `${env.brandName} · Console`
    return () => {
      robots.remove()
      referrer.remove()
      document.title = previousTitle
    }
  }, [])

  return (
    <div className="flex min-h-screen bg-canvas">
      <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-surface">
        <div className="border-b border-border px-4 py-4">
          <p className="text-caption font-semibold tracking-wide text-subtle uppercase">
            {env.brandName}
          </p>
          <p className="text-body font-semibold text-fg">Console</p>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'text-secondary flex items-center gap-2.5 rounded-lg px-3 py-2 transition-colors',
                  isActive ? 'bg-brand-soft font-medium text-brand-on-soft' : 'text-muted hover:bg-raised hover:text-fg',
                )
              }
            >
              <item.icon className="size-4 shrink-0" aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          <div className="mb-2 flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-caption truncate text-fg" title={admin?.email}>
                {admin?.email}
              </p>
              <Badge tone={admin?.role === 'owner' ? 'brand' : 'neutral'} className="mt-1">
                {admin?.role === 'owner' ? 'Owner' : 'Analyst — read only'}
              </Badge>
            </div>
            <IconButton
              label="Sign out of the console"
              onClick={async () => {
                await signOut()
                navigate('/admin/login', { replace: true })
              }}
            >
              <LogOut className="size-4" />
            </IconButton>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-x-hidden">
        <div className="mx-auto max-w-6xl px-6 py-6">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

/** Shared page heading, so every console screen lines up. */
export function PageHeading({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold text-fg">{title}</h1>
        {description && <p className="text-secondary mt-1 text-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}

/**
 * The line that appears on every screen showing account data.
 *
 * Kept in one component because it is a claim the product makes publicly, and a claim
 * repeated in five hand-written variants is a claim that will eventually disagree with
 * itself.
 */
export function ZeroKnowledgeNote({ className }: { className?: string }) {
  return (
    <p className={cn('text-caption text-subtle', className)}>
      Counts, types and timestamps only. Item contents, names and web addresses are
      encrypted with a key derived from each person’s master password — {env.brandName}{' '}
      has never received it and cannot compute it.
    </p>
  )
}
