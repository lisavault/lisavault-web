import type { BlogBlock, BlogPost } from './types'
import { forgotMasterPassword } from './forgot-master-password'
import { whatTheServerCanSee } from './what-the-server-can-see'
import { whyUnlockingIsSlow } from './why-unlocking-is-slow'

export type { BlogBlock, BlogPost } from './types'

/**
 * Every published post. To add one: write a file beside this one, add it here, and add
 * its URL to `public/sitemap.xml` — `src/test/blog.test.tsx` fails until you do.
 */
const ALL: BlogPost[] = [forgotMasterPassword, whatTheServerCanSee, whyUnlockingIsSlow]

/** Newest first. */
export const posts: BlogPost[] = [...ALL].sort((a, b) => b.date.localeCompare(a.date))

export const postBySlug = (slug: string | undefined): BlogPost | undefined =>
  posts.find((p) => p.slug === slug)

const textOf = (block: BlogBlock): string =>
  'text' in block ? block.text : block.items.join(' ')

/** Minutes to read at ~220 words a minute, never less than one. */
export const readingMinutes = (post: BlogPost): number => {
  const words = post.body.map(textOf).join(' ').split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 220))
}

/** "24 August 2026" — written out, so nobody reads 08/09 the American way. */
export const formatPostDate = (date: string): string =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
