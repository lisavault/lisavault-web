import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * tailwind-merge has to be told about the named type scale in `index.css`.
 *
 * Out of the box it reads `text-caption/secondary/body/lead` as text *colours*,
 * so a size class and a colour class land in the same conflict group and the
 * earlier one is silently dropped. That cost us `text-brand-fg` on every filled
 * Button — a near-black label on the violet primary and the red danger button —
 * and `text-caption` on every Badge, which then rendered at the inherited 16px.
 * Neither the contrast test nor the type-scale test can see it: both read
 * tokens and source, and this happens at runtime inside the merge.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [{ text: ['caption', 'secondary', 'body', 'lead'] }],
    },
  },
})

/** Merge Tailwind classes, letting later ones win conflicts. */
export const cn = (...inputs: ClassValue[]): string => twMerge(clsx(inputs))

/** "3 minutes ago", "yesterday", "12 Mar 2026" — India-friendly formatting. */
export function relativeTime(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000)

  if (seconds < 45) return 'just now'
  if (seconds < 90) return 'a minute ago'
  if (seconds < 3600) return `${Math.floor(seconds / 60)} minutes ago`
  if (seconds < 7200) return 'an hour ago'
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hours ago`
  if (seconds < 172800) return 'yesterday'
  if (seconds < 2592000) return `${Math.floor(seconds / 86400)} days ago`

  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export const formatDate = (value: string | Date): string =>
  new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export const formatDateTime = (value: string | Date): string =>
  new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

/** ₹99 / month, ₹0 → "Free". */
export const formatInr = (amount: number): string =>
  amount === 0
    ? 'Free'
    : new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
      }).format(amount)

export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  ms: number,
): (...args: A) => void {
  let timer: ReturnType<typeof setTimeout>
  return (...args: A) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }
}

/** Normalise a user-typed URL for display and favicon lookup. */
export function hostFromUri(uri: string): string | null {
  if (!uri) return null
  try {
    return new URL(uri.includes('://') ? uri : `https://${uri}`).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

/** Deterministic accent per item, so the vault list reads as a scannable colour map. */
export function colorFromString(value: string): string {
  let hash = 0
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) | 0
  const hue = Math.abs(hash) % 360
  return `oklch(0.62 0.16 ${hue})`
}

export const initialsOf = (name: string): string =>
  name
    .split(/[\s.\-_]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '?'
