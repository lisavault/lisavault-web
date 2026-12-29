import { clearReferral, pendingReferral } from '@/lib/referral'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'

import { nextFromSearch } from '@/lib/safe-redirect'
import { ArrowLeft, ArrowRight, Mail, Sparkles } from 'lucide-react'
import { toast } from 'sonner'

import { StrengthMeter, useStrength } from '@/components/security/StrengthMeter'
import { RecoveryKitCard } from '@/components/security/RecoveryKitCard'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/controls'
import { CodeInput, Field, Input, PasswordInput } from '@/components/ui/field'
import { ApiError } from '@/lib/api/client'
import { authApi, type SessionResponse } from '@/lib/api/endpoints'
import {
  createAccountKeys,
  ACCOUNT_KDF,
  KdfUnavailableError,
} from '@/lib/crypto'
import { generatePassphrase, DEFAULT_PASSPHRASE_OPTIONS } from '@/lib/security/generator'
import { masterPasswordIssues } from '@/lib/security/strength'
import { useSessionStore } from '@/stores/session'
import { cn } from '@/lib/utils'
import { AuthLayout } from './AuthLayout'

/**
 * Signup, in four steps.
 *
 *   1. email      → a code is emailed
 *   2. code       → proves the address, returns a registration token
 *   3. password   → ALL key generation happens here, locally
 *   4. kit        → the Recovery Kit, shown once and confirmed
 *
 * Step 3 is where the account really exists: keys are generated in the browser, the
 * vault key is wrapped twice, and only ciphertext plus a derived hash is posted. The
 * server receives an account it cannot read.
 *
 * Step 4 is not skippable by accident. A zero-knowledge product's worst outcome is a
 * user locked out forever, and the kit is the only thing standing between them and it.
 */

type Step = 'email' | 'code' | 'password' | 'kit'

const STEPS: { id: Step; label: string }[] = [
  { id: 'email', label: 'Email' },
  { id: 'code', label: 'Verify' },
  { id: 'password', label: 'Password' },
  { id: 'kit', label: 'Kit' },
]

export function SignupPage() {
  const navigate = useNavigate()
  const location = useLocation()
  /**
   * Where to go once the account exists and the Recovery Kit has been acknowledged.
   *
   * The pricing page sends people here with `?next=/vault/settings/billing` when they
   * click Subscribe while signed out. Ignoring it dropped them into an empty vault
   * having lost the thing they actually came to do — the worst possible moment to lose
   * somebody, since they had just decided to pay.
   *
   * ⚠️ `RedirectIfSignedIn` reads the SAME parameter and usually wins the race, because
   * `applySession` below flips the session to unlocked and redirects in that render.
   * Both go through `safeRedirect`, so they cannot disagree about the destination or
   * about which destinations are safe.
   */
  const returnTo = nextFromSearch(location.search)
  const applySession = useSessionStore((s) => s.applySession)

  const [step, setStep] = useState<Step>('email')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // ?email= pre-fills — an invitation was sent to a specific address, and signing up with
  // any other one would leave that invitation unfound.
  const [email, setEmail] = useState(() => {
    const value = new URLSearchParams(location.search).get('email') ?? ''
    return /^[^\s@]+@[^\s@]+$/.test(value) ? value : ''
  })
  const [code, setCode] = useState('')
  const [registrationToken, setRegistrationToken] = useState('')
  // True when the server couldn't actually send the mail (dev only) — see below.
  const [mailDegraded, setMailDegraded] = useState(false)

  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [hint, setHint] = useState('')
  const [understood, setUnderstood] = useState(false)

  const [recoveryCode, setRecoveryCode] = useState('')
  const [kitSaved, setKitSaved] = useState(false)

  /**
   * The created session, held back until the Recovery Kit is acknowledged.
   *
   * Activating it immediately flips the session store to "unlocked", and this route is
   * wrapped in <RedirectIfSignedIn> — which then navigates straight to /vault and
   * unmounts this page before the kit can render. The account would exist with its one
   * and only recovery code never shown to anyone. So the session is applied on the last
   * click instead.
   */
  const [pendingSession, setPendingSession] = useState<{
    session: SessionResponse
    vaultKey: CryptoKey
  } | null>(null)

  const strength = useStrength(password, [email])
  const issues = masterPasswordIssues(password, strength.score, email)

  const stepIndex = STEPS.findIndex((s) => s.id === step)

  // ── step 1: email ─────────────────────────────────────────────
  const submitEmail = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await authApi.registerStart(email)
      setMailDegraded(response.emailDelivery === 'degraded')
      setStep('code')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the code.')
    } finally {
      setBusy(false)
    }
  }

  // ── step 2: code ──────────────────────────────────────────────
  const submitCode = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { registrationToken: token } = await authApi.registerVerify(email, code)
      setRegistrationToken(token)
      setStep('password')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That code did not work.')
    } finally {
      setBusy(false)
    }
  }

  const resendCode = async () => {
    try {
      const response = await authApi.registerStart(email)
      setMailDegraded(response.emailDelivery === 'degraded')
      toast.success('New code sent')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not resend the code.')
    }
  }

  // ── step 3: master password (all the crypto) ──────────────────
  const submitPassword = async (event: FormEvent) => {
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
      // 🔴 ONE KDF FOR EVERY ACCOUNT — see ACCOUNT_KDF in lib/crypto/kdf.ts.
      //
      // This used to pick PBKDF2 when `navigator.deviceMemory` reported under 1 GB, which
      // is what made the KDF per-account, which is what forced a fresh client to ASK the
      // unauthenticated `prelogin` which one to use — the whole basis of the downgrade
      // attack reported 2026-09-08. The fallback fired only on a Chromium browser claiming
      // under a gigabyte (the property does not exist on Safari or Firefox, where we
      // correctly assumed Argon2id was fine), and no account on record ever used it.
      // Trading a device class that barely exists for a live attack surface is a bad deal.
      const kdf = ACCOUNT_KDF

      // Everything below happens in this browser: master key, vault key, both wraps,
      // the RSA pair, and the Recovery Kit.
      const account = await createAccountKeys(email, password, kdf)

      const session = await authApi.registerComplete({
        registrationToken,
        authHash: account.authHash,
        kdf: account.kdf,
        protectedSymmetricKey: account.protectedSymmetricKey,
        protectedSymmetricKeyRecovery: account.protectedSymmetricKeyRecovery,
        recoveryVerifier: account.recoveryVerifier,
        publicKey: account.publicKey,
        protectedPrivateKey: account.protectedPrivateKey,
        pqPublicKey: account.pqPublicKey,
        protectedPqPrivateKey: account.protectedPqPrivateKey,
        masterPasswordHint: hint,
        referralCode: pendingReferral() ?? undefined,
      })
      // Sent once. Whether it counted is the server's call; either way it is used up.
      clearReferral()

      // The account now exists server-side. Do NOT activate the session yet — see
      // pendingSession above. Show the Recovery Kit first; it is the only copy.
      setPendingSession({ session, vaultKey: account.vaultKey })
      setRecoveryCode(account.recoveryCode)
      setStep('kit')
      setBusy(false)
    } catch (err) {
      // Never report an environment failure (e.g. blocked WebAssembly) as a
      // problem with what the user typed — see KdfUnavailableError.
      setError(
        err instanceof ApiError || err instanceof KdfUnavailableError
          ? err.message
          : `Could not create your account: ${err instanceof Error ? err.message : 'unexpected error'}`,
      )
      setBusy(false)
    }
  }

  const suggestPassphrase = () => {
    const suggestion = generatePassphrase({ ...DEFAULT_PASSPHRASE_OPTIONS, words: 4 })
    setPassword(suggestion)
    setConfirm(suggestion)
  }

  return (
    <AuthLayout
      title={step === 'kit' ? 'Save your Recovery Kit' : 'Create your vault'}
      subtitle={
        step === 'email' ? 'Free, unlimited passwords. No card needed.'
        : step === 'code' ? <>We sent a 6-digit code to <span className="text-fg">{email}</span>.</>
        : step === 'password' ? 'This one password protects everything else. Choose it carefully.'
        : 'One last step — and the most important one.'
      }
      wide={step === 'kit'}
      footer={
        step === 'email' ? (
          <>
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-brand hover:underline">
              Sign in
            </Link>
          </>
        ) : undefined
      }
    >
      {/* progress */}
      <div className="mb-6 flex items-center gap-1.5" aria-label={`Step ${stepIndex + 1} of 4`}>
        {STEPS.map((item, index) => (
          <div key={item.id} className="flex flex-1 flex-col gap-1.5">
            <div
              className={cn(
                'h-1 rounded-full transition-colors',
                index <= stepIndex ? 'bg-brand' : 'bg-border',
              )}
            />
            <span
              className={cn(
                'text-caption whitespace-nowrap transition-colors',
                index === stepIndex ? 'font-medium text-fg' : 'text-subtle',
              )}
            >
              {item.label}
            </span>
          </div>
        ))}
      </div>

      {/* ── step 1 ─────────────────────────────────────────────── */}
      {step === 'email' && (
        <form onSubmit={submitEmail} className="space-y-4">
          <Field
            label="Email"
            htmlFor="signup-email"
            hint="Used to sign in, and to verify it's you if you ever need to recover."
          >
            <Input
              id="signup-email"
              type="email"
              required
              autoFocus
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              icon={<Mail className="size-4" />}
              disabled={busy}
            />
          </Field>

          {error && <ErrorNote>{error}</ErrorNote>}

          <Button type="submit" fullWidth size="lg" loading={busy} icon={<ArrowRight className="size-4" />}>
            Continue
          </Button>
        </form>
      )}

      {/* ── step 2 ─────────────────────────────────────────────── */}
      {step === 'code' && (
        <form onSubmit={submitCode} className="space-y-4">
          {/* Only ever true in development — in production a failed send is an error,
              not a silent fallback. Without this the screen claims a code was sent and
              the user waits on an inbox that will stay empty. */}
          {mailDegraded && (
            <div className="rounded-xl border border-warning/25 bg-warning-soft p-4 text-body leading-relaxed">
              <p className="font-medium text-fg">No email was actually sent</p>
              <p className="mt-1 text-muted">
                The server couldn't reach its mail provider, so it printed your code to
                its console instead. Check the terminal running the backend — look for
                <span className="font-mono text-fg"> EMAIL NOT SENT</span>.
              </p>
              <p className="mt-1 text-subtle">
                Usually means the SES sender address isn't verified.
              </p>
            </div>
          )}

          <Field label="Verification code" hint="It expires in 10 minutes.">
            <CodeInput value={code} onChange={setCode} autoFocus disabled={busy} />
          </Field>

          {error && <ErrorNote>{error}</ErrorNote>}

          <Button type="submit" fullWidth size="lg" loading={busy} disabled={code.length < 6}>
            Verify email
          </Button>

          <div className="flex items-center justify-between pt-1 text-body">
            <button
              type="button"
              onClick={() => setStep('email')}
              className="inline-flex items-center gap-1 text-muted hover:text-fg"
            >
              <ArrowLeft className="size-3.5" />
              Change email
            </button>
            <button type="button" onClick={resendCode} className="text-brand hover:underline">
              Resend code
            </button>
          </div>
        </form>
      )}

      {/* ── step 3 ─────────────────────────────────────────────── */}
      {step === 'password' && (
        <form onSubmit={submitPassword} className="space-y-5">
          <Field
            label="Master password"
            htmlFor="new-master"
            action={
              <button
                type="button"
                onClick={suggestPassphrase}
                className="inline-flex items-center gap-1 text-body text-brand hover:underline"
              >
                <Sparkles className="size-3.5" />
                Suggest one
              </button>
            }
          >
            <PasswordInput
              id="new-master"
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

          <Field label="Confirm master password" htmlFor="confirm-master">
            <PasswordInput
              id="confirm-master"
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

          <Field
            label="Hint (optional)"
            htmlFor="hint"
            hint="Emailed to you if you ask for it. Never store the password itself here."
          >
            <Input
              id="hint"
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder="e.g. the line from that song"
              maxLength={200}
              disabled={busy}
              invalid={!!hint && !!password && hint.toLowerCase().includes(password.toLowerCase())}
            />
          </Field>

          {/* The one thing every new user must actually understand. */}
          <div className="rounded-xl border border-border bg-raised p-4">
            <Checkbox
              checked={understood}
              onCheckedChange={setUnderstood}
              label="I understand this password can't be reset"
              description="It never reaches our servers, so we can't recover it. If you forget it, only your Recovery Kit — generated in the next step — can get you back in."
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
            {busy ? 'Generating your keys…' : 'Create vault'}
          </Button>

          {busy && (
            <p className="text-center text-secondary text-subtle">
              Deriving your key with Argon2id. This takes a moment by design — it's what
              makes the password expensive to attack.
            </p>
          )}
        </form>
      )}

      {/* ── step 4 ─────────────────────────────────────────────── */}
      {step === 'kit' && (
        <div className="space-y-5">
          <RecoveryKitCard recoveryCode={recoveryCode} email={email} />

          <div className="no-print space-y-4 border-t border-border pt-5">
            <Checkbox
              checked={kitSaved}
              onCheckedChange={setKitSaved}
              label="I've saved my Recovery Kit somewhere safe"
              description="You won't be shown this code again. You can generate a new one later from Settings, which replaces this one."
            />

            <Button
              fullWidth
              size="lg"
              disabled={!kitSaved || !pendingSession}
              onClick={() => {
                // Now it is safe to go "signed in": the kit has been shown and
                // acknowledged, so the redirect this triggers costs nothing.
                if (pendingSession) {
                  applySession(pendingSession.session, pendingSession.vaultKey)
                }
                navigate(returnTo, { replace: true })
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
