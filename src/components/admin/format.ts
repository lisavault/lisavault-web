/** Small formatters and design tokens shared across the console. */

/**
 * The chart palette — five slots, fixed order, never cycled.
 *
 * Validated with the dataviz palette checker in BOTH modes (dark surface #2a2733,
 * light #ffffff); all five checks pass in each:
 *
 *   lightness band · chroma floor · CVD separation (worst adjacent pair ΔE 11.4 under
 *   deuteranopia) · normal-vision floor (worst adjacent 21.4) · contrast ≥ 3:1
 *
 * Slot 1 is the product's own violet, because it is the colour of every single-series
 * chart here and single-series is most of them. Green and red are NOT adjacent slots —
 * that pair collapses under deuteranopia, which is what forced this ordering.
 *
 * Re-validate before changing a value:
 *   node scripts/validate_palette.js "#7c5cf0,#c07f12,#0fa3a3,#e0625f,#3f8fd6" \
 *     --mode dark --surface "#2a2733"
 */
export const CHART_PALETTE = ['#7c5cf0', '#c07f12', '#0fa3a3', '#e0625f', '#3f8fd6'] as const

/** 1,284 · 12.9K · 4.2M — proportional figures, so it reads right at display sizes. */
export function compact(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const abs = Math.abs(value)
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`
  if (abs >= 10_000) return `${(value / 1000).toFixed(abs >= 100_000 ? 0 : 1)}K`
  return value.toLocaleString()
}

const RELATIVE = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 60 * 60 * 1000],
  ['month', 30 * 24 * 60 * 60 * 1000],
  ['week', 7 * 24 * 60 * 60 * 1000],
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
]

/** "3 days ago" · "Never" — `null` is a real state here, not missing data. */
export function since(value: string | null | undefined, fallback = 'Never'): string {
  if (!value) return fallback
  const elapsed = Date.now() - new Date(value).getTime()
  if (Math.abs(elapsed) < 60_000) return 'just now'
  for (const [unit, ms] of UNITS) {
    if (Math.abs(elapsed) >= ms) return RELATIVE.format(-Math.round(elapsed / ms), unit)
  }
  return 'just now'
}

/** Absolute timestamp in IST, matching how every other dashboard here reads dates. */
export function istDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

export function istDate(value: string | null | undefined): string {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
  }).format(new Date(value))
}

/** Audit event keys are snake_case on the wire; these are the human labels. */
export const EVENT_LABELS: Record<string, string> = {
  register: 'Account created',
  login: 'Signed in',
  login_failed: 'Failed sign-in',
  logout: 'Signed out',
  password_changed: 'Master password changed',
  recovery_used: 'Recovery Kit used',
  recovery_rotated: 'Recovery Kit rotated',
  two_factor_enabled: 'Two-factor enabled',
  two_factor_disabled: 'Two-factor disabled',
  session_revoked: 'Device revoked',
  sessions_revoked_all: 'Signed out everywhere',
  vault_exported: 'Vault exported',
  vault_imported: 'Vault imported',
  items_purged: 'Trash emptied',
  hint_requested: 'Password hint requested',
  account_deleted: 'Account deleted',
}

export const ADMIN_ACTION_LABELS: Record<string, string> = {
  login: 'Operator signed in',
  login_failed: 'Failed operator sign-in',
  logout: 'Operator signed out',
  password_changed: 'Operator password changed',
  two_factor_enabled: 'Operator enabled two-factor',
  two_factor_reset: 'Operator authenticator reset',
  admin_created: 'Operator created',
  admin_updated: 'Operator updated',
  admin_disabled: 'Operator disabled',
  sessions_revoked: 'Operator sessions revoked',
  viewed_user: 'Viewed an account',
  user_disabled: 'Account disabled',
  user_enabled: 'Account re-enabled',
  exported_report: 'Report exported',
}

export const labelFor = (map: Record<string, string>, key: string): string =>
  map[key] ?? key.replace(/_/g, ' ')
