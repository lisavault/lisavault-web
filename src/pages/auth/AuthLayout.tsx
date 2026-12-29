import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'

import { Logo } from '@/components/ui/logo'
import { cn } from '@/lib/utils'

/**
 * The frame around every auth screen.
 *
 * Deliberately calm and uncluttered: this is where someone types the one password that
 * protects everything else, and a busy page is a page that hides a phishing tell. The
 * reassurance strip at the bottom is not decoration — it restates, at the exact moment
 * of typing, that the password is not being transmitted.
 */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  wide,
}: {
  title: string
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  return (
    <div className="bg-aurora flex min-h-dvh flex-col bg-canvas">
      <header className="px-6 py-6">
        <Link to="/" className="inline-block" aria-label="Home">
          <Logo />
        </Link>
      </header>

      <main className="flex flex-1 items-start justify-center px-5 pt-4 pb-16">
        <div className={cn('w-full animate-fade-up', wide ? 'max-w-2xl' : 'max-w-md')}>
          <div className="mb-7 space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
            {subtitle && (
              <p className="text-body leading-relaxed text-muted">{subtitle}</p>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 shadow-xl shadow-black/5 sm:p-7">
            {children}
          </div>

          {footer && <div className="mt-5 text-center text-sm text-muted">{footer}</div>}

          <p className="mt-8 flex items-start justify-center gap-2 text-center text-body leading-relaxed text-subtle">
            <ShieldCheck className="mt-px size-4 shrink-0 text-accent" aria-hidden />
            <span>
              Your master password is never sent to us. Everything is encrypted on this
              device before it leaves.
            </span>
          </p>
        </div>
      </main>
    </div>
  )
}
