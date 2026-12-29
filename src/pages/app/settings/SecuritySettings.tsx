import { useEffect, useState } from 'react'
import {
  Copy,
  Laptop,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'

import { RecoveryKitCard } from '@/components/security/RecoveryKitCard'
import { StrengthMeter, useStrength } from '@/components/security/StrengthMeter'
import { Button, IconButton } from '@/components/ui/button'
import { CodeInput, Field, PasswordInput } from '@/components/ui/field'
import { Badge, Card, CardBody, CardHeader, Separator, Spinner } from '@/components/ui/surface'
import { ConfirmDialog, Dialog } from '@/components/ui/overlay'
import { ApiError, setAccessToken, setRefreshToken } from '@/lib/api/client'
import { accountApi, type AuditEvent, type DeviceSession } from '@/lib/api/endpoints'
import { changeMasterPassword, rotateRecoveryKit } from '@/lib/crypto'
import { accountKdf } from '@/lib/crypto/kdf'
import { masterPasswordIssues } from '@/lib/security/strength'
import { formatDateTime, relativeTime } from '@/lib/utils'
import { proveMasterPassword, useSessionStore } from '@/stores/session'

/**
 * Security settings: master password, Recovery Kit, two-factor, devices, activity log.
 *
 * Everything on this page that changes a credential re-derives keys locally and sends
 * only ciphertext. Changing the master password, in particular, re-wraps a 32-byte key
 * — it does not re-encrypt the vault, and does not need to.
 */
export function SecuritySettings() {
  const profile = useSessionStore((s) => s.profile)
  const keys = useSessionStore((s) => s.keys)
  const refreshProfile = useSessionStore((s) => s.refreshProfile)

  const [passwordDialog, setPasswordDialog] = useState(false)
  const [kitDialog, setKitDialog] = useState(false)
  const [twoFactorDialog, setTwoFactorDialog] = useState(false)
  const [newKit, setNewKit] = useState<string | null>(null)

  const [sessions, setSessions] = useState<DeviceSession[] | null>(null)
  const [events, setEvents] = useState<AuditEvent[] | null>(null)
  const [revokeAllOpen, setRevokeAllOpen] = useState(false)

  const loadSessions = () =>
    accountApi
      .sessions()
      .then((response) => setSessions(response.sessions))
      .catch(() => setSessions([]))

  useEffect(() => {
    void loadSessions()
    void accountApi
      .auditLog(25)
      .then((response) => setEvents(response.events))
      .catch(() => setEvents([]))
  }, [])

  if (!profile || !keys) return null

  return (
    <div className="space-y-5">
      {/* master password */}
      <Card>
        <CardHeader
          title="Master password"
          description="The one password that unlocks everything. Changing it re-wraps your vault key — none of your items are touched."
          action={
            <Button variant="secondary" size="sm" onClick={() => setPasswordDialog(true)}>
              Change
            </Button>
          }
        />
      </Card>

      {/* recovery kit */}
      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              Recovery Kit
              {profile.hasRecoveryKit ? (
                <Badge tone="success">Active</Badge>
              ) : (
                <Badge tone="danger">Missing</Badge>
              )}
            </span>
          }
          description="The only way back in if you forget your master password. Generating a new one immediately retires the old."
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setKitDialog(true)}
              icon={<RefreshCw className="size-3.5" />}
            >
              New kit
            </Button>
          }
        />
      </Card>

      {/* two-factor */}
      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              Two-factor authentication
              {profile.twoFactorEnabled ? (
                <Badge tone="success">On</Badge>
              ) : (
                <Badge>Off</Badge>
              )}
            </span>
          }
          description="A second code at sign-in. Protects your account even if someone learns your master password."
          action={
            <Button variant="secondary" size="sm" onClick={() => setTwoFactorDialog(true)}>
              {profile.twoFactorEnabled ? 'Manage' : 'Turn on'}
            </Button>
          }
        />
        {!profile.twoFactorEnabled && (
          <CardBody className="pt-3">
            <p className="rounded-lg border border-border bg-raised p-3 text-secondary leading-relaxed text-muted">
              Use a <span className="text-fg">separate authenticator app</span> for this,
              not bitsaver's own authenticator — a second factor stored in the thing it
              protects isn't a second factor.
            </p>
          </CardBody>
        )}
      </Card>

      {/* devices */}
      <Card>
        <CardHeader
          title="Signed-in devices"
          description="Every browser with a live session. Revoking one signs it out immediately."
          action={
            <Button variant="secondary" size="sm" onClick={() => setRevokeAllOpen(true)}>
              Sign out everywhere
            </Button>
          }
        />
        <CardBody className="pt-4">
          {!sessions ? (
            <Spinner label="Loading devices…" />
          ) : sessions.length === 0 ? (
            <p className="text-secondary text-subtle">No active sessions found.</p>
          ) : (
            <ul className="divide-y divide-border">
              {sessions.map((session) => (
                <li key={session.id} className="flex items-center gap-3 py-3">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-raised text-subtle">
                    {/Android|iPhone|iPad|Mobile/i.test(session.userAgent) ? (
                      <Smartphone className="size-4" />
                    ) : (
                      <Laptop className="size-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-fg">
                      {session.deviceName || 'Unknown device'}
                    </div>
                    <div className="truncate text-caption text-subtle">
                      {session.ip || 'unknown IP'} · last used {relativeTime(session.lastUsedAt)}
                    </div>
                  </div>
                  <IconButton
                    label="Revoke this session"
                    onClick={async () => {
                      try {
                        await accountApi.revokeSession(session.id)
                        await loadSessions()
                        toast.success('Device signed out')
                      } catch (error) {
                        toast.error('Could not revoke', { description: (error as Error).message })
                      }
                    }}
                  >
                    <Trash2 className="size-4" />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {/* activity */}
      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              <ScrollText className="size-4 text-subtle" />
              Security log
              <Badge tone="accent">Free</Badge>
            </span>
          }
          description="Sign-ins, password changes and exports. Bitwarden keeps this for Enterprise plans."
        />
        <CardBody className="pt-4">
          {!events ? (
            <Spinner label="Loading activity…" />
          ) : events.length === 0 ? (
            <p className="text-secondary text-subtle">Nothing recorded yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {events.map((event) => (
                <li key={event.id} className="flex items-baseline justify-between gap-4 py-2.5">
                  <span className="text-sm text-fg">{describeEvent(event)}</span>
                  <span className="shrink-0 text-caption text-subtle" title={formatDateTime(event.createdAt)}>
                    {relativeTime(event.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <ChangePasswordDialog
        open={passwordDialog}
        onOpenChange={setPasswordDialog}
        onDone={(kit) => {
          setPasswordDialog(false)
          setNewKit(kit)
          void refreshProfile()
        }}
      />

      <RotateKitDialog
        open={kitDialog}
        onOpenChange={setKitDialog}
        onDone={(kit) => {
          setKitDialog(false)
          setNewKit(kit)
          void refreshProfile()
        }}
      />

      <TwoFactorDialog
        open={twoFactorDialog}
        onOpenChange={setTwoFactorDialog}
        enabled={profile.twoFactorEnabled}
        onDone={() => {
          setTwoFactorDialog(false)
          void refreshProfile()
        }}
      />

      {/* Shown after a password change or kit rotation — the new kit, once. */}
      <Dialog
        open={!!newKit}
        onOpenChange={(open) => !open && setNewKit(null)}
        title="Your new Recovery Kit"
        description="The previous kit no longer works. Save this one now."
        size="lg"
        footer={
          <Button onClick={() => setNewKit(null)}>I've saved it</Button>
        }
      >
        {newKit && <RecoveryKitCard recoveryCode={newKit} email={profile.email} />}
      </Dialog>

      <ConfirmDialog
        open={revokeAllOpen}
        onOpenChange={setRevokeAllOpen}
        title="Sign out on every device?"
        description="Including this one. You'll need your master password to sign back in."
        confirmLabel="Sign out everywhere"
        destructive
        onConfirm={async () => {
          try {
            await accountApi.revokeAllSessions()
            await useSessionStore.getState().signOut()
          } catch (error) {
            toast.error('Could not sign out', { description: (error as Error).message })
          }
        }}
      />
    </div>
  )
}

// ── change master password ──────────────────────────────────────

function ChangePasswordDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: (recoveryCode: string) => void
}) {
  const profile = useSessionStore((s) => s.profile)
  const keys = useSessionStore((s) => s.keys)

  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const strength = useStrength(next, [profile?.email ?? ''])
  const issues = masterPasswordIssues(next, strength.score, profile?.email ?? '')

  const submit = async () => {
    if (next !== confirm) return setError('The two passwords do not match.')
    if (issues.length) return setError(issues[0])
    if (!profile || !keys) return

    setBusy(true)
    setError(null)
    try {
      // Re-derives from the current password rather than exporting the in-memory key,
      // so the long-lived vault key never has to be extractable.
      const result = await changeMasterPassword(
        profile.email,
        current,
        next,
        keys.protectedSymmetricKey,
        accountKdf(profile.kdf),
      )

      const response = await accountApi.changePassword({
        currentAuthHash: result.currentAuthHash,
        newAuthHash: result.authHash,
        kdf: result.kdf,
        protectedSymmetricKey: result.protectedSymmetricKey,
        protectedSymmetricKeyRecovery: result.protectedSymmetricKeyRecovery,
        recoveryVerifier: result.recoveryVerifier,
      })

      // Every other session was revoked; this one gets the fresh pair.
      setAccessToken(response.accessToken)
      setRefreshToken(response.refreshToken)

      setCurrent('')
      setNext('')
      setConfirm('')
      toast.success('Master password changed', {
        description: 'Other devices have been signed out.',
      })
      onDone(result.recoveryCode)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'That current password is not correct.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Change master password"
      description="Your items stay exactly as they are — only the key that wraps them is re-encrypted."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy} disabled={!current || !next || next !== confirm}>
            Change password
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Current master password">
          <PasswordInput
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            revealLabel="current password"
          />
        </Field>

        <Separator />

        <Field label="New master password">
          <PasswordInput
            value={next}
            onChange={(e) => setNext(e.target.value)}
            autoComplete="new-password"
            revealLabel="new password"
          />
        </Field>
        <StrengthMeter password={next} result={strength} />

        <Field label="Confirm new password">
          <PasswordInput
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
            invalid={!!confirm && confirm !== next}
            revealLabel="new password"
          />
        </Field>

        <p className="rounded-lg border border-border bg-raised p-3 text-secondary leading-relaxed text-muted">
          You'll be given a new Recovery Kit, and every other signed-in device will be
          signed out.
        </p>

        {error && <p className="text-secondary text-danger">{error}</p>}
      </div>
    </Dialog>
  )
}

// ── rotate the Recovery Kit ─────────────────────────────────────

function RotateKitDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: (recoveryCode: string) => void
}) {
  const profile = useSessionStore((s) => s.profile)
  const keys = useSessionStore((s) => s.keys)

  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!profile || !keys) return
    setBusy(true)
    setError(null)
    try {
      const result = await rotateRecoveryKit(
        profile.email,
        password,
        keys.protectedSymmetricKey,
        accountKdf(profile.kdf),
      )
      await accountApi.rotateRecovery({
        authHash: result.authHash,
        protectedSymmetricKeyRecovery: result.protectedSymmetricKeyRecovery,
        recoveryVerifier: result.recoveryVerifier,
      })
      setPassword('')
      onDone(result.recoveryCode)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That master password is not correct.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Generate a new Recovery Kit"
      description="Do this if the old kit may have been seen by someone else."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy} disabled={!password}>
            Generate
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="rounded-lg border border-warning/25 bg-warning-soft p-3 text-secondary leading-relaxed text-muted">
          The current kit stops working the moment the new one is created. If you can't
          find your existing kit, that's exactly why you should do this.
        </p>

        <Field label="Master password" hint="Whoever holds a kit can reset your password, so this needs confirming.">
          <PasswordInput
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            autoFocus
            revealLabel="master password"
          />
        </Field>

        {error && <p className="text-secondary text-danger">{error}</p>}
      </div>
    </Dialog>
  )
}

// ── two-factor ──────────────────────────────────────────────────

function TwoFactorDialog({
  open,
  onOpenChange,
  enabled,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  enabled: boolean
  onDone: () => void
}) {
  const [password, setPassword] = useState('')
  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null)
  const [code, setCode] = useState('')
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reset = () => {
    setPassword('')
    setSetup(null)
    setCode('')
    setBackupCodes(null)
    setError(null)
  }

  const beginSetup = async () => {
    setBusy(true)
    setError(null)
    try {
      const authHash = await proveMasterPassword(password)
      setSetup(await accountApi.twoFactorSetup(authHash))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start setup.')
    } finally {
      setBusy(false)
    }
  }

  const verify = async () => {
    setBusy(true)
    setError(null)
    try {
      const response = await accountApi.twoFactorVerify(code)
      setBackupCodes(response.backupCodes)
      toast.success('Two-factor authentication is on')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That code is not correct.')
    } finally {
      setBusy(false)
    }
  }

  const disable = async () => {
    setBusy(true)
    setError(null)
    try {
      const authHash = await proveMasterPassword(password)
      await accountApi.twoFactorDisable(authHash)
      toast.success('Two-factor authentication turned off')
      reset()
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not turn it off.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) reset()
      }}
      title={enabled ? 'Two-factor authentication' : 'Turn on two-factor authentication'}
      description={
        backupCodes
          ? 'Save these backup codes somewhere safe.'
          : enabled
            ? 'Confirm your master password to turn it off.'
            : 'Scan the code with an authenticator app on a different device.'
      }
      footer={
        backupCodes ? (
          <Button
            onClick={() => {
              reset()
              onDone()
            }}
          >
            Done
          </Button>
        ) : enabled ? (
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={disable} loading={busy} disabled={!password}>
              Turn off
            </Button>
          </>
        ) : setup ? (
          <>
            <Button variant="secondary" onClick={() => setSetup(null)}>
              Back
            </Button>
            <Button onClick={verify} loading={busy} disabled={code.length < 6}>
              Verify and enable
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={beginSetup} loading={busy} disabled={!password}>
              Continue
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {backupCodes ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              {backupCodes.map((backupCode) => (
                <code
                  key={backupCode}
                  className="rounded-lg border border-border bg-raised px-3 py-2 text-center font-mono text-secondary text-fg"
                >
                  {backupCode}
                </code>
              ))}
            </div>
            <Button
              variant="secondary"
              fullWidth
              icon={<Copy className="size-4" />}
              onClick={() => {
                void navigator.clipboard.writeText(backupCodes.join('\n'))
                toast.success('Backup codes copied')
              }}
            >
              Copy all
            </Button>
            <p className="text-secondary leading-relaxed text-muted">
              Each works once, if you lose access to your authenticator app. They are
              shown only now.
            </p>
          </>
        ) : enabled ? (
          <Field label="Master password">
            <PasswordInput
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              autoComplete="current-password"
              revealLabel="master password"
            />
          </Field>
        ) : setup ? (
          <>
            <div className="flex justify-center rounded-xl border border-border bg-white p-4">
              <img src={setup.qrDataUrl} alt="Two-factor QR code" className="size-44" />
            </div>
            <Field label="Or enter this key manually">
              <code className="block rounded-lg border border-border bg-raised px-3 py-2 font-mono text-secondary break-all text-fg">
                {setup.secret}
              </code>
            </Field>
            <Field label="Enter the 6-digit code to confirm">
              <CodeInput value={code} onChange={setCode} autoFocus />
            </Field>
          </>
        ) : (
          <>
            <div className="flex gap-3 rounded-xl border border-border bg-raised p-4">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
              <p className="text-secondary leading-relaxed text-muted">
                Use an authenticator app on a <span className="text-fg">different device</span>
                {' '}— storing this second factor inside the vault it protects would defeat it.
              </p>
            </div>
            <Field label="Master password">
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                autoComplete="current-password"
                revealLabel="master password"
              />
            </Field>
          </>
        )}

        {error && <p className="text-secondary text-danger">{error}</p>}
      </div>
    </Dialog>
  )
}

const EVENT_LABELS: Record<string, string> = {
  register: 'Account created',
  login: 'Signed in',
  login_failed: 'Failed sign-in attempt',
  logout: 'Signed out',
  password_changed: 'Master password changed',
  recovery_used: 'Account recovered with Recovery Kit',
  recovery_rotated: 'New Recovery Kit generated',
  two_factor_enabled: 'Two-factor authentication turned on',
  two_factor_disabled: 'Two-factor authentication turned off',
  session_revoked: 'A device was signed out',
  sessions_revoked_all: 'Signed out on all devices',
  vault_exported: 'Vault exported',
  vault_imported: 'Items imported',
  items_purged: 'Items permanently deleted',
  hint_requested: 'Master password hint emailed',
  agent_added: 'AI agent given access',
  agent_removed: 'AI agent access removed',
  agent_secret_used: 'Secret used by an AI agent',
  agent_request_denied: 'AI agent request denied',
  cli_secret_read: 'Secret read on the command line',
}

/** What a command-line or agent event did — fixed words from the server, never item names. */
const TOOL_LABELS: Record<string, string> = {
  run: 'ran a program', inject: 'filled a file', get: 'read a value', totp: 'took a code',
  reveal: 'revealed a value', create: 'saved an item',
}

function describeEvent(event: AuditEvent): string {
  const label = EVENT_LABELS[event.event] ?? event.event
  const count = event.meta && typeof event.meta.count === 'number' ? event.meta.count : null
  const device = event.deviceName ? ` · ${event.deviceName}` : ''
  const agent = typeof event.meta?.agent === 'string' && event.meta.agent ? ` · “${event.meta.agent}”` : ''
  const tool = typeof event.meta?.tool === 'string' ? TOOL_LABELS[event.meta.tool] : undefined
  const what = tool ? ` — ${tool}` : ''
  return count !== null ? `${label}${what} (${count})${agent}${device}` : `${label}${what}${agent}${device}`
}
