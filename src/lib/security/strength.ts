/**
 * Password strength.
 *
 * Backed by zxcvbn, which estimates how many guesses a real attacker needs rather than
 * counting character classes. That distinction is the whole point: "P@ssw0rd!" satisfies
 * every "one uppercase, one symbol, one number" rule ever written and falls in
 * milliseconds, while "correct horse battery staple" fails all of them and does not.
 *
 * zxcvbn and its dictionaries are ~400KB, so they load lazily — the login screen never
 * pays for them. Until they arrive, a cheap heuristic keeps the meter responsive.
 */

export interface StrengthResult {
  /** 0 (terrible) … 4 (strong) — zxcvbn's scale. */
  score: 0 | 1 | 2 | 3 | 4
  label: string
  /** Plain-language advice, at most a couple of lines. */
  feedback: string[]
  /** Human-readable crack time for an offline attacker at a fast hash rate. */
  crackTime: string
  loading: boolean
}

const LABELS: Record<number, string> = {
  0: 'Very weak',
  1: 'Weak',
  2: 'Fair',
  3: 'Strong',
  4: 'Very strong',
}

export const STRENGTH_TONES: Record<number, 'danger' | 'warning' | 'success'> = {
  0: 'danger',
  1: 'danger',
  2: 'warning',
  3: 'success',
  4: 'success',
}

/** One crack-time estimate, e.g. { base: 36, display: 'years' } → "36 years". */
interface CrackTime {
  base: number | null
  seconds: number
  display: string
}

interface ZxcvbnOutput {
  score: 0 | 1 | 2 | 3 | 4
  feedback: { warning: string | null; suggestions: string[] }
  /**
   * NOTE the name. This is `crackTimes` in @zxcvbn-ts/core v3 — not the
   * `crackTimesDisplay` of the original zxcvbn — and each entry is an object rather
   * than a string. Reading the old name threw on every analysis, silently leaving the
   * strength meter stuck on its rough heuristic.
   */
  crackTimes: Record<string, CrackTime | undefined>
}

/** "36 years", "54 minutes", "less than a second". */
function formatCrackTime(estimate: CrackTime | undefined): string {
  if (!estimate) return ''
  if (estimate.display === 'ltSecond') return 'less than a second'
  return estimate.base === null ? estimate.display : `${estimate.base} ${estimate.display}`
}

type ZxcvbnFn = (password: string, userInputs?: string[]) => ZxcvbnOutput

let zxcvbnPromise: Promise<ZxcvbnFn> | null = null

/**
 * Load and configure zxcvbn once, shared by every caller.
 *
 * Uses the factory API rather than the global-options singleton, so the dictionaries
 * are bound to one instance instead of mutating module-level state.
 */
async function loadZxcvbn(): Promise<ZxcvbnFn> {
  if (!zxcvbnPromise) {
    zxcvbnPromise = (async () => {
      const [{ ZxcvbnFactory }, common, english] = await Promise.all([
        import('@zxcvbn-ts/core'),
        import('@zxcvbn-ts/language-common'),
        // ONLY the English sentences (4 KB) — not the package index, which pulls ~900 KB of
        // word lists. Without translations, zxcvbn-ts shows its raw keys ("anotherWord",
        // "l33t") to people at sign-up (audit 2026-12-28).
        import('@zxcvbn-ts/language-en/dist/translations.mjs'),
      ])
      const language = common.default ?? common

      const instance = new ZxcvbnFactory({
        dictionary: language.dictionary,
        graphs: language.adjacencyGraphs,
        translations: (english as { default: unknown }).default as never,
      })

      return (password, userInputs) =>
        instance.check(password, userInputs) as unknown as ZxcvbnOutput
    })()
  }
  return zxcvbnPromise
}

/**
 * A rough score available synchronously, so the meter moves on the first keystroke.
 * Intentionally conservative — it never claims "very strong".
 */
export function quickStrength(password: string): StrengthResult {
  const length = password.length
  let score: StrengthResult['score'] = 0

  if (length >= 8) score = 1
  if (length >= 12 && /[a-z]/.test(password) && /[A-Z0-9]/.test(password)) score = 2
  if (length >= 16) score = 3

  return {
    score,
    label: LABELS[score],
    feedback: [],
    crackTime: '',
    loading: true,
  }
}

/**
 * The real analysis. `userInputs` should include the person's email and name — zxcvbn
 * penalises passwords built out of them, which is exactly the mistake people make.
 */
export async function analyzeStrength(
  password: string,
  userInputs: string[] = [],
): Promise<StrengthResult> {
  if (!password) {
    return { score: 0, label: LABELS[0], feedback: [], crackTime: '', loading: false }
  }

  try {
    const zxcvbn = await loadZxcvbn()
    const result = zxcvbn(password, userInputs.filter(Boolean))

    const feedback = [
      result.feedback.warning,
      ...result.feedback.suggestions,
    ].filter((item): item is string => !!item)

    return {
      score: result.score,
      label: LABELS[result.score],
      feedback,
      // "offline, fast hashing" is the honest scenario for a leaked password database.
      crackTime: formatCrackTime(result.crackTimes?.offlineFastHashingXPerSecond),
      loading: false,
    }
  } catch (error) {
    // Never let strength analysis take down the caller. This is advisory UI sitting on
    // the signup path; a failure here must degrade to the rough heuristic, not block
    // someone from creating an account or reject a password we simply couldn't score.
    console.warn('[lisavault] strength analysis unavailable:', error)
    return { ...quickStrength(password), loading: false }
  }
}

/**
 * The bar we hold a MASTER password to, which is stricter than for a site password.
 * There is no reset link behind it — if it's guessed, everything is.
 */
export const MASTER_PASSWORD_MIN_LENGTH = 12
export const MASTER_PASSWORD_MIN_SCORE = 3

export function masterPasswordIssues(password: string, score: number, email: string): string[] {
  const issues: string[] = []

  if (password.length < MASTER_PASSWORD_MIN_LENGTH) {
    issues.push(`Use at least ${MASTER_PASSWORD_MIN_LENGTH} characters.`)
  }
  if (email && password.toLowerCase().includes(email.split('@')[0].toLowerCase())) {
    issues.push("Don't build it out of your email address.")
  }
  if (score < MASTER_PASSWORD_MIN_SCORE && password.length >= MASTER_PASSWORD_MIN_LENGTH) {
    issues.push('Too predictable — try a passphrase of four or five random words.')
  }
  return issues
}
