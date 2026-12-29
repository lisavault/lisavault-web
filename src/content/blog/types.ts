/**
 * Blog posts are typed data, not Markdown.
 *
 * No Markdown library and no `dangerouslySetInnerHTML` on a site that holds decrypted
 * vault items: a post is a list of blocks, and inline text supports exactly two things —
 * `**bold**` and `[label](/path)` links — rendered by `components/marketing/BlogBody.tsx`.
 *
 * 🔴 Every post is a public product claim. Before adding one, check it against the
 * claim guardrails in our marketing guide: no audit claim, name exactly what
 * the server can see, no fabricated users or quotes, and only features that are live on
 * the date the post carries.
 */
export type BlogBlock =
  | { type: 'p'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  /** A short highlighted aside — a limit, a warning, a rule worth remembering. */
  | { type: 'note'; text: string }

export interface BlogPost {
  /** URL segment under /blog/. Permanent once published — links to it get shared. */
  slug: string
  title: string
  /** Meta description and index-card summary. Keep it under 160 characters. */
  description: string
  /** YYYY-MM-DD, the date shown on the post. */
  date: string
  author: string
  tags: string[]
  body: BlogBlock[]
}
