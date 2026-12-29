import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Copy, ShieldCheck } from 'lucide-react'

import { env } from '@/config/env'
import { ApiError } from '@/lib/api/client'
import { adminAuthApi } from '@/lib/api/admin-endpoints'
import { useAdminSessionStore } from '@/stores/admin-session'
import { Button } from '@/components/ui/button'
import { Field, Input, PasswordInput } from '@/components/ui/field'
import { Card, CardBody } from '@/components/ui/surface'
import type { AdminSessionResponse, TwoFactorSetup } from '@/types/admin'

/**
 * Console sign-in.
 *
 * Four steps, because two-factor is not optional here:
 *
 *   credentials → totp        an enrolled operator
 *   credentials → enrol       an operator who has never set up an authenticator; the
 *                             server hands back a token that reaches the enrolment
 *                             routes and nothing else, so there is no way past this
 *                             screen into the data
 *   enrol → backup            ten single-use codes, shown once
 *
 * The session from a successful enrolment is held until the backup codes are
 * acknowledged. Applying it immediately would let someone click through to the
 * dashboard past the only screen those codes ever appear on — the same mistake the
 * signup flow made with the Recovery Kit.
 */

type Step = 'credentials' | 'totp' | 'enrol' | 'backup'

export default function AdminLoginPage() {
  const navigate = useNavigate()
  const applySession = useAdminSessionStore((state) => state.applySession)
  const beginEnrolment = useAdminSessionStore((state) => state.beginEnrolment)

  const [step, setStep] = useState<Step>('credentials')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null)
  const [backupCodes, setBackupCodes] = useState<string[]>([])
  const [pendingSession, setPendingSession] = useState<AdminSessionResponse | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)

  const fail = (err: unknown) => {
    setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
  }

  const submitCredentials = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await adminAuthApi.login({ email, password, code: code || undefined })

      if ('twoFactorRequired' in result) {
        setStep('totp')
        return
      }
      if ('enrolmentRequired' in result) {
        beginEnrolment(result.enrolmentToken, result.admin)
        setSetup(await adminAuthApi.twoFactorSetup(true))
        setStep('enrol')
        return
      }
      applySession(result)
      navigate('/admin', { replace: true })
    } catch (err) {
      fail(err)
      // Wrong TOTP code sends you back to the start: the server counts it as a failed
      // login and locks the account after five, so silently letting someone retype the
      // code forever would just walk them into a lockout.
      if (step === 'totp') setCode('')
    } finally {
      setBusy(false)
    }
  }

  const confirmEnrolment = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await adminAuthApi.twoFactorVerify(code, true)
      setBackupCodes(result.backupCodes)
      setPendingSession(result)
      setStep('backup')
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <p className="text-caption font-semibold tracking-wide text-subtle uppercase">
            {env.brandName}
          </p>
          <h1 className="text-xl font-semibold text-fg">Operations console</h1>
          <p className="text-secondary mt-1 text-muted">
            Staff only. This console shows account metrics — never anyone’s vault.
          </p>
        </div>

        <Card>
          <CardBody className="space-y-4">
            {step === 'credentials' && (
              <form onSubmit={submitCredentials} className="space-y-4">
                <Field label="Email" htmlFor="admin-email">
                  <Input
                    id="admin-email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                    autoFocus
                  />
                </Field>
                <Field label="Password" htmlFor="admin-password">
                  <PasswordInput
                    id="admin-password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </Field>
                {error && <p className="text-secondary text-danger">{error}</p>}
                <Button type="submit" fullWidth loading={busy}>
                  Continue
                </Button>
              </form>
            )}

            {step === 'totp' && (
              <form onSubmit={submitCredentials} className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-lg border border-border bg-raised p-3">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
                  <p className="text-secondary text-muted">
                    Enter the six-digit code from your authenticator. A backup code works too.
                  </p>
                </div>
                <Field label="Authentication code" htmlFor="admin-totp">
                  <Input
                    id="admin-totp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    required
                    autoFocus
                  />
                </Field>
                {error && <p className="text-secondary text-danger">{error}</p>}
                <Button type="submit" fullWidth loading={busy}>
                  Sign in
                </Button>
                <button
                  type="button"
                  className="text-caption w-full text-muted hover:text-fg"
                  onClick={() => {
                    setStep('credentials')
                    setCode('')
                    setError('')
                  }}
                >
                  Back
                </button>
              </form>
            )}

            {step === 'enrol' && setup && (
              <form onSubmit={confirmEnrolment} className="space-y-4">
                <div>
                  <h2 className="text-body font-semibold text-fg">Set up two-factor</h2>
                  <p className="text-secondary mt-1 text-muted">
                    Required before this console will show you anything. Scan the code with
                    an authenticator app.
                  </p>
                </div>
                <img
                  src={setup.qrDataUrl}
                  alt="Two-factor setup QR code"
                  className="mx-auto size-44 rounded-lg bg-white p-2"
                />
                <div className="rounded-lg border border-border bg-sunken p-3">
                  <p className="text-caption text-subtle">Or enter this key manually</p>
                  <p className="mt-1 font-mono text-sm break-all text-fg">{setup.secret}</p>
                </div>
                <Field label="Code from your app" htmlFor="admin-enrol-code">
                  <Input
                    id="admin-enrol-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    required
                    autoFocus
                  />
                </Field>
                {error && <p className="text-secondary text-danger">{error}</p>}
                <Button type="submit" fullWidth loading={busy}>
                  Turn on two-factor
                </Button>
              </form>
            )}

            {step === 'backup' && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-body font-semibold text-fg">Save your backup codes</h2>
                  <p className="text-secondary mt-1 text-muted">
                    Ten single-use codes, shown once. Each one gets you in if you lose your
                    authenticator. There is no screen that shows them again.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-sunken p-3">
                  {backupCodes.map((backupCode) => (
                    <code key={backupCode} className="font-mono text-sm text-fg">
                      {backupCode}
                    </code>
                  ))}
                </div>
                <Button
                  variant="secondary"
                  fullWidth
                  icon={<Copy className="size-4" />}
                  onClick={async () => {
                    await navigator.clipboard.writeText(backupCodes.join('\n'))
                    toast.success('Backup codes copied')
                  }}
                >
                  Copy codes
                </Button>
                <label className="text-secondary flex items-start gap-2.5 text-muted">
                  <input
                    type="checkbox"
                    className="mt-1 size-4 accent-[var(--brand-solid)]"
                    checked={acknowledged}
                    onChange={(event) => setAcknowledged(event.target.checked)}
                  />
                  I have saved these somewhere safe.
                </label>
                <Button
                  fullWidth
                  disabled={!acknowledged}
                  onClick={() => {
                    if (!pendingSession) return
                    applySession(pendingSession)
                    navigate('/admin', { replace: true })
                  }}
                >
                  Open the console
                </Button>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
