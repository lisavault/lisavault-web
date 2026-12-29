import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Lock, LogOut } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Field, PasswordInput } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/controls'
import { isSharedDevice, setSharedDevice } from '@/lib/storage/device-key'
import { useSessionStore } from '@/stores/session'
import { KdfUnavailableError } from '@/lib/crypto'
import { KdfAssertionError, KdfRejectedError } from '@/lib/crypto/kdf'
import { KdfMismatchError } from '@/lib/crypto/kdf-pin'

/**
 * The lock screen.
 *
 * Shown when the session is valid but the vault key is gone — after an idle timeout, a
 * tab switch, a manual lock, or a page reload without "stay unlocked".
 *
 * Unlocking is entirely local: derive, unwrap, done. No network call, which means an
 * attacker cannot rate-limit-probe our server for guesses, and equally means we cannot
 * lock them out after N attempts. The defence is the KDF: every guess costs them the
 * same ~500ms of Argon2id it costs the real user.
 */
export function UnlockScreen() {
  const profile = useSessionStore((s) => s.profile)
  const lockReason = useSessionStore((s) => s.lockReason)
  const unlock = useSessionStore((s) => s.unlock)
  const refreshProfile = useSessionStore((s) => s.refreshProfile)
  const signOut = useSessionStore((s) => s.signOut)

  const [password, setPassword] = useState('')
  const [shared, setShared] = useState(isSharedDevice)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    // Not every failure is a wrong password (audit 2026-12-28 — and the project rule:
    // never report a local failure as bad credentials).
    const securityRefusal = (err: unknown) => err instanceof KdfRejectedError || err instanceof KdfMismatchError
      || err instanceof KdfAssertionError || err instanceof KdfUnavailableError
    try {
      setSharedDevice(shared)
      await unlock(password)
    } catch (err) {
      if (securityRefusal(err)) {
        setError((err as Error).message)
        setBusy(false)
        return
      }
      // The master password may have been changed on ANOTHER device: this tab still holds the
      // old wrapped key, so the new password fails here while the old one would work. Fetch
      // the account's keys once and retry — only if they actually changed, so a mistyped
      // password still costs one slow attempt, not two.
      try {
        const before = useSessionStore.getState().keys?.protectedSymmetricKey
        await refreshProfile()
        if (useSessionStore.getState().keys?.protectedSymmetricKey !== before) {
          await unlock(password)
          return
        }
      } catch (retryErr) {
        if (securityRefusal(retryErr)) {
          setError((retryErr as Error).message)
          setBusy(false)
          return
        }
      }
      setError('That master password is not correct.')
      setBusy(false)
    }
  }

  const reasonCopy =
    lockReason === 'idle'
      ? 'Locked after a period of inactivity.'
      : lockReason === 'hidden'
        ? 'Locked when you switched away.'
        : null

  return (
    <div className="bg-aurora flex min-h-dvh flex-col items-center justify-center bg-canvas px-5">
      <div className="w-full max-w-sm animate-fade-up">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-5 flex size-14 items-center justify-center rounded-2xl border border-border bg-surface text-brand shadow-lg shadow-black/5">
            <Lock className="size-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-fg">Your vault is locked</h1>
          {profile && <p className="mt-1 text-sm text-muted">{profile.email}</p>}
          {reasonCopy && <p className="mt-2 text-body text-subtle">{reasonCopy}</p>}
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xl shadow-black/5"
        >
          <Field label="Master password" htmlFor="unlock-password">
            <PasswordInput
              id="unlock-password"
              autoComplete="current-password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Master password"
              revealLabel="master password"
              disabled={busy}
            />
          </Field>

          <Checkbox
            checked={shared}
            onCheckedChange={setShared}
            label="This is a shared or public computer"
            description="Locks the moment the page is refreshed or closed. On your own device, leave it unticked — refreshing keeps you unlocked until your idle time runs out."
          />

          {error && (
            <p className="rounded-xl border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-body text-danger">
              {error}
            </p>
          )}

          <Button type="submit" fullWidth size="lg" loading={busy}>
            {busy ? 'Unlocking…' : 'Unlock'}
          </Button>
        </form>

        <div className="mt-5 flex items-center justify-between text-body">
          <Link to="/recover" className="text-muted hover:text-fg hover:underline">
            Forgotten it?
          </Link>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1.5 text-muted hover:text-fg"
          >
            <LogOut className="size-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  )
}
