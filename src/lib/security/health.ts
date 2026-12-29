import { CipherType, type DecryptedCipher } from '@/types/vault'
import { checkBreachedBatch } from './breach'
import { analyzeStrength } from './strength'

/**
 * Vault health.
 *
 * Bitwarden puts these reports behind a paid plan. They are the single most useful
 * thing a password manager can tell someone — "these eleven accounts share one
 * password, and it's in a breach" is a concrete, actionable problem — so they are free
 * here, and that is a deliberate competitive choice, not an oversight.
 *
 * Every check runs locally against the already-decrypted vault. Nothing is uploaded;
 * the breach check is k-anonymous (see breach.ts).
 */

export type IssueKind = 'breached' | 'reused' | 'weak' | 'old' | 'noTotp' | 'unsecuredUri'

export interface HealthIssue {
  kind: IssueKind
  cipher: DecryptedCipher
  /** Breach count, reuse count, or age in days, depending on `kind`. */
  detail: number
  /** 0–100, how much this drags the score down. Higher is worse. */
  severity: number
}

export interface HealthReport {
  score: number
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
  totalLogins: number
  issues: HealthIssue[]
  byKind: Record<IssueKind, HealthIssue[]>
  /** Set when the breach check couldn't reach HIBP, so the UI can say so honestly. */
  breachCheckFailed: boolean
  checkedAt: string
}

const OLD_PASSWORD_DAYS = 365

const SEVERITY: Record<IssueKind, number> = {
  breached: 40, // a known-breached password is being actively tried against accounts
  reused: 25, // one breach becomes many
  weak: 20,
  old: 8,
  noTotp: 5,
  unsecuredUri: 5,
}

const daysSince = (iso?: string): number =>
  iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : 0

/**
 * Build the report.
 *
 * `onProgress` is reported because on a large vault the breach pass takes a few
 * seconds, and a progress bar is much better than a spinner that looks stuck.
 */
export async function analyzeVaultHealth(
  ciphers: DecryptedCipher[],
  options: { checkBreaches?: boolean; onProgress?: (done: number, total: number) => void } = {},
): Promise<HealthReport> {
  const { checkBreaches = true, onProgress } = options

  const logins = ciphers.filter(
    (c) => !c.deletedAt && c.type === CipherType.Login && c.data.login?.password,
  )

  const issues: HealthIssue[] = []
  let breachCheckFailed = false

  // ── reuse ─────────────────────────────────────────────────────
  // Counted across the whole vault, since reuse is a property of the set, not the item.
  const passwordUsage = new Map<string, DecryptedCipher[]>()
  for (const cipher of logins) {
    const password = cipher.data.login!.password
    const bucket = passwordUsage.get(password)
    if (bucket) bucket.push(cipher)
    else passwordUsage.set(password, [cipher])
  }

  for (const [, group] of passwordUsage) {
    if (group.length < 2) continue
    for (const cipher of group) {
      issues.push({
        kind: 'reused',
        cipher,
        detail: group.length,
        severity: SEVERITY.reused,
      })
    }
  }

  // ── strength, age, TOTP, transport ────────────────────────────
  const strengths = await Promise.all(
    logins.map((cipher) => analyzeStrength(cipher.data.login!.password)),
  )

  logins.forEach((cipher, index) => {
    const login = cipher.data.login!

    if (strengths[index].score <= 1) {
      issues.push({ kind: 'weak', cipher, detail: strengths[index].score, severity: SEVERITY.weak })
    }

    const age = daysSince(login.passwordUpdatedAt ?? cipher.createdAt)
    if (age > OLD_PASSWORD_DAYS) {
      issues.push({ kind: 'old', cipher, detail: age, severity: SEVERITY.old })
    }

    // A site that supports 2FA and isn't using it is worth flagging, but we cannot
    // know which sites those are — so this only reports what's missing, softly.
    if (!login.totp) {
      issues.push({ kind: 'noTotp', cipher, detail: 0, severity: SEVERITY.noTotp })
    }

    if (login.uris?.some((uri) => uri.uri.startsWith('http://'))) {
      issues.push({ kind: 'unsecuredUri', cipher, detail: 0, severity: SEVERITY.unsecuredUri })
    }
  })

  // ── breaches ──────────────────────────────────────────────────
  if (checkBreaches && logins.length) {
    const results = await checkBreachedBatch(
      logins.map((c) => c.data.login!.password),
      6,
      onProgress,
    )

    for (const cipher of logins) {
      const count = results.get(cipher.data.login!.password)
      if (count === null) breachCheckFailed = true
      else if (count && count > 0) {
        issues.push({ kind: 'breached', cipher, detail: count, severity: SEVERITY.breached })
      }
    }
  }

  // ── score ─────────────────────────────────────────────────────
  // Average penalty per login, so a large tidy vault isn't punished for its size. The
  // informational checks (missing TOTP, http URIs) are excluded — they are advice, not
  // failures, and letting them drag the grade down would make the number meaningless.
  const scored = issues.filter((i) => i.kind !== 'noTotp' && i.kind !== 'unsecuredUri')
  const penalty = scored.reduce((sum, issue) => sum + issue.severity, 0)
  const score = logins.length
    ? Math.max(0, Math.round(100 - penalty / logins.length))
    : 100

  const byKind = issues.reduce(
    (acc, issue) => {
      acc[issue.kind].push(issue)
      return acc
    },
    {
      breached: [], reused: [], weak: [], old: [], noTotp: [], unsecuredUri: [],
    } as Record<IssueKind, HealthIssue[]>,
  )

  return {
    score,
    grade: score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F',
    totalLogins: logins.length,
    issues,
    byKind,
    breachCheckFailed,
    checkedAt: new Date().toISOString(),
  }
}

export const ISSUE_COPY: Record<
  IssueKind,
  { title: string; description: string; tone: 'danger' | 'warning' | 'neutral' }
> = {
  breached: {
    title: 'Exposed in a data breach',
    description:
      'This exact password appears in a known breach. Attackers try leaked passwords against other sites first — change it wherever it is used.',
    tone: 'danger',
  },
  reused: {
    title: 'Used more than once',
    description:
      'One site being breached hands an attacker every account sharing this password. Give each account its own.',
    tone: 'danger',
  },
  weak: {
    title: 'Easy to guess',
    description: 'Short or predictable enough to fall to an automated attack.',
    tone: 'warning',
  },
  old: {
    title: 'Not changed in over a year',
    description:
      'Not urgent on its own — worth doing for accounts that matter, or if the site has had an incident.',
    tone: 'neutral',
  },
  noTotp: {
    title: 'No two-factor code stored',
    description:
      'If this site supports two-factor authentication, adding it here protects the account even if the password leaks.',
    tone: 'neutral',
  },
  unsecuredUri: {
    title: 'Uses an insecure http:// address',
    description: 'Anything sent to this address travels unencrypted. Prefer the https:// version.',
    tone: 'neutral',
  },
}
