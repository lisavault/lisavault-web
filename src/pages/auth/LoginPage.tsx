import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { KeyRound, Mail } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { CodeInput, Field, Input, PasswordInput } from '@/components/ui/field'
import { ApiError } from '@/lib/api/client'
import { authApi, type SessionResponse } from '@/lib/api/endpoints'
import { computeAuthHash, KdfUnavailableError, unlockVaultKey } from '@/lib/crypto'
import { accountKdf, KdfAssertionError, KdfRejectedError } from '@/lib/crypto/kdf'
import { assertKdfConsistent, KdfMismatchError } from '@/lib/crypto/kdf-pin'
import { Checkbox } from '@/components/ui/controls'
import { isSharedDevice, setSharedDevice } from '@/lib/storage/device-key'
import { useSessionStore } from '@/stores/session'
import { ensurePqKeys } from '@/lib/vault/pq-upgrade'
import { AuthLayout } from './AuthLayout'

/**
 * Sign in.
 *
 * Three round trips, and the order matters:
 *   1. prelogin  — fetch this account's KDF parameters (we can't derive without them)
 *   2. derive    — Argon2id in this browser; the master password never leaves
 *   3. login     — send only the derived authHash, get back the WRAPPED vault key
 *
 * Then the wrapped key is unwrapped locally.
 *
 * 🔴 STEP 1 IS THE DANGEROUS ONE, and it used to say here that a lying server "still
 * learns nothing". That is false. `prelogin` is unauthenticated, so the server chooses
 * the parameters of the computation we then run on the master password, and `authHash`
 * is sent in step 3 — before the wrapped key arrives in step 3's response. A downgrade
 * therefore cannot be caught by the unwrap failing: the hash is already gone. Answering
 * "PBKDF2, 1 iteration" would harvest a salted single SHA-256 of the master password.
 *
 * The fix is that we no longer ask. `accountKdf()` returns the compiled-in ACCOUNT_KDF
 * and treats the server's answer as a CROSS-CHECK, throwing if it differs — so nothing
 * the server says can influence a computation on the master password, including on a
 * device that has never seen this account. `assertKdfWithinBounds` inside deriveMasterKey
 * remains as a second line and still guards archive parameters, which legitimately vary.
 */
export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  /**
   * Where to go after signing in.
   *
   * `RequireVault` redirects here with the guarded route in `state.from`. Ignoring it
   * meant anyone following a deep link while signed out — an emergency-access
   * invitation being the case that actually matters — landed on their vault with the
   * link's token silently discarded.
   *
   * Only relative paths are honoured: taking an absolute URL from navigation state
   * would be an open redirect.
   */
  const from = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from
  const returnTo =
    from?.pathname && from.pathname.startsWith('/') && !from.pathname.startsWith('//')
      ? `${from.pathname}${from.search ?? ''}`
      : '/vault'
  const applySession = useSessionStore((s) => s.applySession)

  // ?email= pre-fills (the invitation landing page passes the invited address).
  const [email, setEmail] = useState(() => {
    const value = new URLSearchParams(location.search).get('email') ?? ''
    return /^[^\s@]+@[^\s@]+$/.test(value) ? value : ''
  })
  const [masterPassword, setMasterPassword] = useState('')
  const [shared, setShared] = useState(isSharedDevice)
  const [totpCode, setTotpCode] = useState('')
  const [needsTotp, setNeedsTotp] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setBusy(true)

    try {
      const { kdf } = await authApi.prelogin(email)

      // The expensive bit — a second or so of Argon2id, entirely local.
      const authHash = await computeAuthHash(email, masterPassword, accountKdf(kdf))

      const response = await authApi.login({
        email,
        authHash,
        totpCode: totpCode || undefined,
      })

      if ('twoFactorRequired' in response) {
        setNeedsTotp(true)
        setBusy(false)
        return
      }

      const session = response as SessionResponse

      // 🔴 Before the unwrap and before any state is applied. The two server-asserted
      // parameter sets must agree; on a device with no pin this is the only evidence of a
      // downgrade there is, and without it the attack is entirely silent — the unwrap
      // succeeds under the honest parameters in this response while authHash already went
      // out under the weak ones.
      assertKdfConsistent(kdf, session.profile.kdf)

      const vaultKey = await unlockVaultKey(
        email,
        masterPassword,
        session.keys.protectedSymmetricKey,
        accountKdf(session.profile.kdf),
      )

      setSharedDevice(shared)
      applySession(session, vaultKey)
      // Accounts made before post-quantum keys existed get theirs now (never blocks sign-in).
      void ensurePqKeys(authHash)
      navigate(returnTo, { replace: true })
    } catch (err) {
      // A failure here is one of three different things, and conflating them is how a
      // broken environment gets misreported as a bad password:
      //
      //   ApiError            → the server's own message ("Incorrect email or master
      //                         password"), which deliberately does NOT distinguish
      //                         "no such account" from "wrong password".
      //   KdfUnavailableError → the browser couldn't run the key derivation at all.
      //                         Nothing to do with credentials; say so plainly.
      //   anything else       → surface the real message rather than guessing.
      if (
        err instanceof KdfRejectedError
        || err instanceof KdfMismatchError
        || err instanceof KdfAssertionError
      ) {
        // Security refusals, not credential failures. Say so plainly — a user who reads
        // "check your password" here will change a password that was never the problem.
        setError(err.message)
      } else if (err instanceof KdfUnavailableError) {
        setError(err.message)
      } else if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError(
          `Could not sign in: ${err instanceof Error ? err.message : 'unexpected error'}`,
        )
      }
      setBusy(false)
    }
  }

  const sendHint = async () => {
    if (!email) {
      setError('Enter your email address first.')
      return
    }
    await authApi.sendHint(email).catch(() => {})
    // Always the same message: whether an account exists is not ours to disclose.
    toast.success('Hint sent', {
      description: `If ${email} has an account with a hint set, it's on its way.`,
    })
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Unlock your vault with your master password."
      footer={
        <>
          New here?{' '}
          {/* Carry the destination through sign-up: someone who followed an invitation
              link and has no account yet used to lose it right here. */}
          <Link
            to={returnTo === '/vault' ? '/signup' : `/signup?next=${encodeURIComponent(returnTo)}`}
            className="font-medium text-brand hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="username"
            required
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            icon={<Mail className="size-4" />}
            disabled={busy || needsTotp}
          />
        </Field>

        <Field
          label="Master password"
          htmlFor="master-password"
          action={
            <button
              type="button"
              onClick={sendHint}
              className="text-body text-brand hover:underline"
            >
              Email me the hint
            </button>
          }
        >
          <PasswordInput
            id="master-password"
            autoComplete="current-password"
            required
            value={masterPassword}
            onChange={(e) => setMasterPassword(e.target.value)}
            placeholder="Your master password"
            revealLabel="master password"
            disabled={busy || needsTotp}
          />
        </Field>

        {needsTotp && (
          <Field
            label="Authentication code"
            hint="From your authenticator app, or one of your backup codes."
          >
            <CodeInput value={totpCode} onChange={setTotpCode} autoFocus disabled={busy} />
          </Field>
        )}

        <Checkbox
          checked={shared}
          onCheckedChange={setShared}
          label="This is a shared or public computer"
          description="Locks the moment the page is refreshed or closed."
        />

        {error && (
          <p className="rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-body text-danger">
            {error}
          </p>
        )}

        <Button
          type="submit"
          fullWidth
          size="lg"
          loading={busy}
          icon={<KeyRound className="size-4" />}
        >
          {busy ? 'Unlocking…' : 'Unlock vault'}
        </Button>

        <div className="pt-1 text-center">
          <Link to="/recover" className="text-body text-muted hover:text-fg hover:underline">
            Forgotten your master password?
          </Link>
        </div>
      </form>
    </AuthLayout>
  )
}
