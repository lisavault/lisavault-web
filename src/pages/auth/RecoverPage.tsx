import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, KeyRound, Mail, ShieldAlert } from 'lucide-react'

import { RecoveryKitCard } from '@/components/security/RecoveryKitCard'
import { StrengthMeter, useStrength } from '@/components/security/StrengthMeter'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/controls'
import { CodeInput, Field, Input, PasswordInput } from '@/components/ui/field'
import { ApiError } from '@/lib/api/client'
import { authApi, type SessionResponse } from '@/lib/api/endpoints'
import { completeRecovery, deriveRecoveryMaterial, isValidRecoveryCodeFormat } from '@/lib/crypto'
import { masterPasswordIssues } from '@/lib/security/strength'
import { useSessionStore } from '@/stores/session'
import { AuthLayout } from './AuthLayout'

/**
 * Account recovery.
 *
 * Both factors are required, and neither alone is enough:
 *   - control of the registered mailbox (an emailed code)
 *   - possession of the Recovery Kit (the printed code)
 *
 * The kit's code is turned into two independent values locally. Only the *verifier*
 * goes to the server, to unlock the door; the *key* stays here and does the actual
 * decryption. So even during recovery, the server never holds anything that could open
 * the vault.
 *
 * The vault key itself is never regenerated — it is unwrapped with the kit and
 * re-wrapped under the new master password, so every stored item survives untouched.
 */

type Step = 'email' | 'verify' | 'password' | 'done'

export function RecoverPage() {
  const navigate = useNavigate()
  const applySession = useSessionStore((s) => s.applySession)

  const [step, setStep] = useState<Step>('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')

  const [recoveryToken, setRecoveryToken] = useState('')
  const [wrappedKey, setWrappedKey] = useState('')

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [understood, setUnderstood] = useState(false)

  const [newKit, setNewKit] = useState('')
  const [kitSaved, setKitSaved] = useState(false)

  /**
   * Held back until the new kit is acknowledged — activating the session flips the
   * store to "unlocked" and <RedirectIfSignedIn> would navigate away from this page
   * before the replacement Recovery Kit could be read. Same trap as SignupPage.
   */
  const [pendingSession, setPendingSession] = useState<{
    session: SessionResponse
    vaultKey: CryptoKey
  } | null>(null)

  const strength = useStrength(password, [email])
  const issues = masterPasswordIssues(password, strength.score, email)

  const startRecovery = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await authApi.recoverStart(email)
      setStep('verify')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start recovery.')
    } finally {
      setBusy(false)
    }
  }

  const verifyBoth = async (event: FormEvent) => {
    event.preventDefault()
    if (!isValidRecoveryCodeFormat(recoveryCode)) {
      setError("That doesn't look like a valid Recovery Kit code.")
      return
    }

    setBusy(true)
    setError(null)
    try {
      // Derived locally. The verifier is safe to send; the key never leaves.
      const { recoveryVerifier } = await deriveRecoveryMaterial(recoveryCode)

      const response = await authApi.recoverVerify({ email, code, recoveryVerifier })
      setRecoveryToken(response.recoveryToken)
      setWrappedKey(response.protectedSymmetricKeyRecovery)
      setStep('password')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not verify those details.')
    } finally {
      setBusy(false)
    }
  }

  const setNewPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (password !== confirm) {
      setError('The two passwords do not match.')
      return
    }
    if (issues.length > 0) {
      setError(issues[0])
      return
    }

    setBusy(true)
    setError(null)
    try {
      // Unwrap with the kit, re-wrap under the new password, mint a fresh kit.
      // The vault key is unchanged, so no stored item needs re-encrypting.
      const result = await completeRecovery(email, recoveryCode, wrappedKey, password)

      const session = await authApi.recoverComplete({
        recoveryToken,
        authHash: result.authHash,
        kdf: result.kdf,
        protectedSymmetricKey: result.protectedSymmetricKey,
        protectedSymmetricKeyRecovery: result.protectedSymmetricKeyRecovery,
        recoveryVerifier: result.recoveryVerifier,
      })

      // Session deferred until the new kit is acknowledged — see pendingSession above.
      setPendingSession({ session, vaultKey: result.vaultKey })
      setNewKit(result.recoveryCode)
      setStep('done')
      setBusy(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not complete recovery.')
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title={
        step === 'done' ? 'You’re back in' :
        step === 'password' ? 'Choose a new master password' :
        'Recover your account'
      }
      subtitle={
        step === 'email' ? "You'll need your Recovery Kit — the code you saved when you signed up."
        : step === 'verify' ? <>Enter the code we emailed to <span className="text-fg">{email}</span>, and your Recovery Kit code.</>
        : step === 'password' ? 'Your vault is intact. Give it a new password to lock it with.'
        : 'Your vault was unlocked with your Recovery Kit and re-locked with your new password.'
      }
      wide={step === 'done'}
      footer={
        step === 'email' ? (
          <Link to="/login" className="text-muted hover:text-fg hover:underline">
            Back to sign in
          </Link>
        ) : undefined
      }
    >
      {step === 'email' && (
        <form onSubmit={startRecovery} className="space-y-4">
          <div className="flex gap-3 rounded-xl border border-warning/25 bg-warning-soft p-4">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" />
            <p className="text-body leading-relaxed text-muted">
              Recovery needs <span className="font-medium text-fg">both</span> access to
              your email <span className="font-medium text-fg">and</span> your Recovery
              Kit. Without the kit, no one — including us — can open your vault.
            </p>
          </div>

          <Field label="Email" htmlFor="recover-email">
            <Input
              id="recover-email"
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              icon={<Mail className="size-4" />}
              disabled={busy}
            />
          </Field>

          {error && <ErrorNote>{error}</ErrorNote>}

          <Button type="submit" fullWidth size="lg" loading={busy}>
            Send recovery code
          </Button>
        </form>
      )}

      {step === 'verify' && (
        <form onSubmit={verifyBoth} className="space-y-5">
          <Field label="Emailed code">
            <CodeInput value={code} onChange={setCode} autoFocus disabled={busy} />
          </Field>

          <Field
            label="Recovery Kit code"
            htmlFor="recovery-code"
            hint="Looks like BS1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX. Dashes and case don't matter."
          >
            <Input
              id="recovery-code"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
              placeholder="BS1-…"
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
              icon={<KeyRound className="size-4" />}
              disabled={busy}
              invalid={!!recoveryCode && !isValidRecoveryCodeFormat(recoveryCode)}
            />
          </Field>

          {error && <ErrorNote>{error}</ErrorNote>}

          <Button
            type="submit"
            fullWidth
            size="lg"
            loading={busy}
            disabled={code.length < 6 || !recoveryCode}
          >
            Verify
          </Button>
        </form>
      )}

      {step === 'password' && (
        <form onSubmit={setNewPassword} className="space-y-5">
          <Field label="New master password" htmlFor="recover-new-password">
            <PasswordInput
              id="recover-new-password"
              autoComplete="new-password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="A long passphrase you'll remember"
              revealLabel="master password"
              disabled={busy}
            />
          </Field>

          <StrengthMeter password={password} result={strength} />

          <Field label="Confirm" htmlFor="recover-confirm">
            <PasswordInput
              id="recover-confirm"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              invalid={!!confirm && confirm !== password}
              placeholder="Type it again"
              revealLabel="master password"
              disabled={busy}
            />
          </Field>

          <div className="rounded-xl border border-border bg-raised p-4">
            <Checkbox
              checked={understood}
              onCheckedChange={setUnderstood}
              label="I understand my old Recovery Kit stops working"
              description="Finishing this issues a brand-new kit and signs you out everywhere else."
            />
          </div>

          {error && <ErrorNote>{error}</ErrorNote>}

          <Button
            type="submit"
            fullWidth
            size="lg"
            loading={busy}
            disabled={!understood || !password || password !== confirm}
          >
            {busy ? 'Re-locking your vault…' : 'Set new password'}
          </Button>
        </form>
      )}

      {step === 'done' && (
        <div className="space-y-5">
          <p className="rounded-xl border border-success/25 bg-success-soft px-4 py-3 text-body leading-relaxed text-muted">
            Every item in your vault came through unchanged — recovery re-wraps the key
            that protects them, it doesn't touch the items themselves.
          </p>

          <RecoveryKitCard recoveryCode={newKit} email={email} />

          <div className="no-print space-y-4 border-t border-border pt-5">
            <Checkbox
              checked={kitSaved}
              onCheckedChange={setKitSaved}
              label="I've saved my new Recovery Kit"
              description="The old one no longer works. This is the only copy of the new one."
            />
            <Button
              fullWidth
              size="lg"
              disabled={!kitSaved || !pendingSession}
              onClick={() => {
                if (pendingSession) {
                  applySession(pendingSession.session, pendingSession.vaultKey)
                }
                navigate('/vault', { replace: true })
              }}
              icon={<ArrowRight className="size-4" />}
            >
              Open my vault
            </Button>
          </div>
        </div>
      )}
    </AuthLayout>
  )
}

function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-body text-danger">
      {children}
    </p>
  )
}
