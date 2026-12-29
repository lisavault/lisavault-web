import type { ReactNode } from 'react'

import { Section, MarketingLayout } from './MarketingLayout'

/**
 * Shared furniture for the legal pages (Terms, Refunds, Contact).
 *
 * These pages exist because a payment gateway, an app store and a customer all need to
 * find them at a stable public URL — so they are plain, scannable and free of the
 * "we may share your data with select partners" boilerplate the Privacy page already
 * refuses to carry. Same voice as the rest of the marketing site: say the specific
 * thing, including where it is inconvenient.
 */

/** Page shell: title, effective date, and a one-paragraph plain-English summary. */
export function LegalPage({
  title,
  updated,
  summary,
  children,
}: {
  title: string
  updated: string
  summary: ReactNode
  children: ReactNode
}) {
  return (
    <MarketingLayout>
      <div className="border-b border-border">
        <Section className="py-14 sm:py-16">
          <div className="max-w-3xl space-y-4">
            <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
              {title}
            </h1>
            <p className="text-body text-muted">Last updated {updated}</p>
            <p className="text-lg leading-relaxed text-muted">{summary}</p>
          </div>
        </Section>
      </div>

      <Section className="max-w-3xl">
        <div className="space-y-10">{children}</div>
      </Section>
    </MarketingLayout>
  )
}

export function Block({
  title,
  id,
  children,
}: {
  title: string
  id?: string
  children: ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-24 space-y-3">
      <h2 className="text-xl font-semibold tracking-tight text-fg">{title}</h2>
      <div className="space-y-3 text-body leading-relaxed text-muted">{children}</div>
    </section>
  )
}

export const Strong = ({ children }: { children: ReactNode }) => (
  <span className="font-medium text-fg">{children}</span>
)
