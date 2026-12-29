import { useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Menu, Moon, Sun, X } from 'lucide-react'

import { Button, IconButton } from '@/components/ui/button'
import { Logo } from '@/components/ui/logo'
import { env } from '@/config/env'
import { cn } from '@/lib/utils'
import { useThemeStore } from '@/stores/theme'

/** Shared chrome for the public pages: nav, footer, and the sign-up call to action. */

const LINKS = [
  { to: '/send', label: 'Send a password' },
  { to: '/security', label: 'Security' },
  { to: '/ai-agents', label: 'AI agents' },
  { to: '/downloads', label: 'Downloads' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/blog', label: 'Blog' },
  { to: '/releases', label: 'What’s new' },
]

export function MarketingLayout({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const theme = useThemeStore((s) => s.theme)
  const setTheme = useThemeStore((s) => s.setTheme)

  const isDark = theme === 'dark'

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-canvas/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 sm:px-8">
          <Link to="/" aria-label={`${env.brandName} home`}>
            <Logo />
          </Link>

          {/* Seven links need the room: below xl they live in the menu, so no label wraps. */}
          <nav className="hidden flex-1 items-center gap-0.5 xl:flex">
            {LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors',
                    isActive ? 'text-fg' : 'text-muted hover:text-fg',
                  )
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <IconButton
              label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
            >
              {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </IconButton>

            <Link to="/login" className="hidden sm:block">
              <Button variant="ghost" size="sm">
                Sign in
              </Button>
            </Link>
            <Link to="/signup">
              <Button size="sm">Get started free</Button>
            </Link>

            <div className="xl:hidden">
              <IconButton
                label={menuOpen ? 'Close menu' : 'Open menu'}
                onClick={() => setMenuOpen((open) => !open)}
              >
                {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
              </IconButton>
            </div>
          </div>
        </div>

        {menuOpen && (
          <nav className="space-y-1 border-t border-border px-5 py-3 xl:hidden">
            {LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setMenuOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm text-muted hover:bg-raised hover:text-fg"
              >
                {link.label}
              </Link>
            ))}
            <Link
              to="/login"
              onClick={() => setMenuOpen(false)}
              className="block rounded-lg px-3 py-2 text-sm text-muted hover:bg-raised hover:text-fg"
            >
              Sign in
            </Link>
          </nav>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-border">
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8">
          <div className="flex flex-col justify-between gap-8 sm:flex-row">
            <div className="max-w-xs space-y-3">
              <Logo />
              <p className="text-body leading-relaxed text-muted">
                {env.brandTagline} An end-to-end encrypted password manager, built in
                India.
              </p>
            </div>

            <div className="flex flex-wrap gap-10 sm:gap-12">
              <div className="space-y-2">
                <div className="text-secondary font-medium tracking-wide text-subtle uppercase">
                  Product
                </div>
                <Link to="/send" className="block text-body text-muted hover:text-fg">
                  Send a password safely
                </Link>
                <Link to="/security" className="block text-body text-muted hover:text-fg">
                  Security
                </Link>
                <Link to="/ai-agents" className="block text-body text-muted hover:text-fg">
                  AI agents
                </Link>
                <Link to="/downloads" className="block text-body text-muted hover:text-fg">
                  Downloads
                </Link>
                <Link to="/pricing" className="block text-body text-muted hover:text-fg">
                  Pricing
                </Link>
                <Link to="/blog" className="block text-body text-muted hover:text-fg">
                  Blog
                </Link>
                <Link to="/releases" className="block text-body text-muted hover:text-fg">
                  What’s new
                </Link>
                <Link to="/signup" className="block text-body text-muted hover:text-fg">
                  Create an account
                </Link>
              </div>

              {/* Reachable from every marketing page on purpose: a payment gateway's
                  website review looks for these links in the footer, and a customer
                  chasing a refund looks in exactly the same place. */}
              <div className="space-y-2">
                <div className="text-secondary font-medium tracking-wide text-subtle uppercase">
                  Legal
                </div>
                <Link to="/privacy" className="block text-body text-muted hover:text-fg">
                  Privacy
                </Link>
                <Link to="/terms" className="block text-body text-muted hover:text-fg">
                  Terms
                </Link>
                <Link to="/refund" className="block text-body text-muted hover:text-fg">
                  Cancellation &amp; refunds
                </Link>
              </div>

              <div className="space-y-2">
                <div className="text-secondary font-medium tracking-wide text-subtle uppercase">
                  Contact
                </div>
                <Link to="/contact" className="block text-body text-muted hover:text-fg">
                  Contact us
                </Link>
                <a
                  href={`mailto:${env.supportEmail}`}
                  className="block text-body text-muted hover:text-fg"
                >
                  {env.supportEmail}
                </a>
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col-reverse items-start justify-between gap-6 border-t border-border pt-6 sm:flex-row sm:items-center">
            <div className="text-secondary text-subtle">
              © {new Date().getFullYear()} {env.brandName}. Your vault is encrypted on your
              device — we couldn't read it if we wanted to.
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

/** Consistent section wrapper for the marketing pages. */
export function Section({
  children,
  className,
  id,
}: {
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <section id={id} className={cn('mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-24', className)}>
      {children}
    </section>
  )
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  centered,
  as = 'h2',
}: {
  eyebrow?: string
  title: string
  description?: ReactNode
  centered?: boolean
  /**
   * Heading level. Defaults to `h2`, which is right for a section INSIDE a page — but a
   * page whose first heading is an h2 has no h1 at all, which is what /pricing shipped
   * with. Pass `as="h1"` for the first heading on a page. Purely semantic: the classes
   * are identical either way, so nothing moves.
   */
  as?: 'h1' | 'h2'
}) {
  const Heading = as
  return (
    <div className={cn('max-w-2xl space-y-3', centered && 'mx-auto text-center')}>
      {eyebrow && (
        <div className="text-secondary font-medium tracking-widest text-brand uppercase">
          {eyebrow}
        </div>
      )}
      <Heading className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
        {title}
      </Heading>
      {description && (
        <p className="text-body leading-relaxed text-muted sm:text-base">{description}</p>
      )}
    </div>
  )
}
