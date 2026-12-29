import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Info } from 'lucide-react'

import type { BlogBlock } from '@/content/blog'

/**
 * Renders a post's blocks. Inline text supports three forms and nothing else:
 * `**bold**`, `` `code` `` and `[label](href)`. Everything is rendered as React text
 * nodes, so nothing in a post can become HTML.
 *
 * Internal links (starting with "/") use the router; anything else opens in a new tab
 * with rel="noopener noreferrer" — a tab opened from this origin must not get a handle
 * on it.
 */
const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g

export function inline(text: string): ReactNode {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-fg">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={i} className="rounded bg-raised px-1.5 py-0.5 font-mono text-[0.9em] text-fg">
          {part.slice(1, -1)}
        </code>
      )
    }
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
    if (link) {
      const [, label, href] = link
      const cls = 'font-medium text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand'
      return href.startsWith('/') ? (
        <Link key={i} to={href} className={cls}>
          {label}
        </Link>
      ) : (
        <a key={i} href={href} target="_blank" rel="noopener noreferrer" className={cls}>
          {label}
        </a>
      )
    }
    return <Fragment key={i}>{part}</Fragment>
  })
}

export function BlogBody({ blocks }: { blocks: BlogBlock[] }) {
  return (
    <div className="space-y-5 text-body leading-relaxed text-muted sm:text-lead sm:leading-relaxed">
      {blocks.map((block, i) => {
        switch (block.type) {
          case 'h2':
            return (
              <h2 key={i} className="pt-6 text-xl font-semibold tracking-tight text-fg sm:text-2xl">
                {block.text}
              </h2>
            )
          case 'p':
            return <p key={i}>{inline(block.text)}</p>
          case 'ul':
            return (
              <ul key={i} className="space-y-2 pl-1">
                {block.items.map((item, j) => (
                  <li key={j} className="flex gap-3">
                    <span aria-hidden className="mt-[0.7em] size-1.5 shrink-0 rounded-full bg-brand" />
                    <span>{inline(item)}</span>
                  </li>
                ))}
              </ul>
            )
          case 'ol':
            return (
              <ol key={i} className="space-y-3">
                {block.items.map((item, j) => (
                  <li key={j} className="flex gap-3">
                    <span
                      aria-hidden
                      className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft font-mono text-caption font-semibold text-brand-on-soft"
                    >
                      {j + 1}
                    </span>
                    <span className="pt-0.5">{inline(item)}</span>
                  </li>
                ))}
              </ol>
            )
          case 'note':
            return (
              <aside
                key={i}
                className="flex gap-3 rounded-card border border-border border-l-4 border-l-brand bg-surface p-5 text-fg"
              >
                <Info className="mt-1 size-5 shrink-0 text-brand" aria-hidden />
                <p>{inline(block.text)}</p>
              </aside>
            )
        }
      })}
    </div>
  )
}
