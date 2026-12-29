import { useEffect, useState } from 'react'

import { analyzeStrength, quickStrength, STRENGTH_TONES, type StrengthResult } from '@/lib/security/strength'
import { cn } from '@/lib/utils'

/**
 * Password strength meter.
 *
 * Four segments rather than a continuous bar: a discrete jump from "weak" to "fair"
 * reads as progress in a way a bar creeping by 3% does not.
 *
 * The heuristic score paints immediately, then zxcvbn's real answer replaces it once
 * its dictionaries finish loading. Analysis is debounced — running it on every
 * keystroke of a long passphrase is wasted work.
 */

const TONE_CLASSES = {
  danger: 'bg-danger',
  warning: 'bg-warning',
  success: 'bg-success',
} as const

export function useStrength(password: string, userInputs: string[] = []): StrengthResult {
  const [result, setResult] = useState<StrengthResult>(() => quickStrength(password))

  useEffect(() => {
    if (!password) {
      setResult({ score: 0, label: 'Very weak', feedback: [], crackTime: '', loading: false })
      return
    }

    setResult(quickStrength(password))

    let cancelled = false
    const timer = setTimeout(() => {
      void analyzeStrength(password, userInputs).then((full) => {
        if (!cancelled) setResult(full)
      })
    }, 180)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // userInputs is a fresh array each render; joining keeps the dependency stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [password, userInputs.join('|')])

  return result
}

export function StrengthMeter({
  password,
  userInputs = [],
  showFeedback = true,
  result: providedResult,
}: {
  password: string
  userInputs?: string[]
  showFeedback?: boolean
  /** Pass a result in when the parent already computed one, to avoid analysing twice. */
  result?: StrengthResult
}) {
  const computed = useStrength(providedResult ? '' : password, userInputs)
  const result = providedResult ?? computed

  const tone = TONE_CLASSES[STRENGTH_TONES[result.score]]

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1" role="meter" aria-valuenow={result.score} aria-valuemin={0} aria-valuemax={4} aria-label="Password strength">
          {[0, 1, 2, 3].map((index) => (
            <div
              key={index}
              className={cn(
                'h-1.5 flex-1 rounded-full transition-colors duration-300',
                password && index <= result.score - 1 ? tone : 'bg-border',
              )}
            />
          ))}
        </div>
        {password && (
          <span
            className={cn(
              'w-24 text-right text-caption font-medium tabular-nums',
              STRENGTH_TONES[result.score] === 'danger' && 'text-danger',
              STRENGTH_TONES[result.score] === 'warning' && 'text-warning',
              STRENGTH_TONES[result.score] === 'success' && 'text-success',
            )}
          >
            {result.label}
          </span>
        )}
      </div>

      {showFeedback && password && result.crackTime && (
        <p className="text-caption text-subtle">
          An attacker with a leaked database would need{' '}
          <span className="text-muted">{result.crackTime}</span> to guess this.
        </p>
      )}

      {showFeedback && result.feedback.length > 0 && (
        <ul className="space-y-0.5">
          {result.feedback.slice(0, 2).map((item) => (
            <li key={item} className="text-caption leading-relaxed text-muted">
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
