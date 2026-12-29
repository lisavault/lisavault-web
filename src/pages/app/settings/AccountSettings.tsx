import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CreditCard } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Field, Input, CodeInput, PasswordInput } from '@/components/ui/field'
import { Card, CardBody, CardHeader } from '@/components/ui/surface'
import { StorageMeter } from '@/components/billing/StorageMeter'
import { ConfirmDialog } from '@/components/ui/overlay'
import { accountApi } from '@/lib/api/endpoints'
import { ApiError } from '@/lib/api/client'
import { proveMasterPassword, useSessionStore } from '@/stores/session'

/**
 * Account settings: who you are, what plan you're on, and how to leave.
 *
 * Account deletion is genuinely irreversible here in a way it isn't for most services —
 * there is no readable backup on our side to restore from — so it takes the master
 * password AND an emailed code, and says so.
 */
export function AccountSettings() {
  const profile = useSessionStore((s) => s.profile)
  const refreshProfile = useSessionStore((s) => s.refreshProfile)
  const signOut = useSessionStore((s) => s.signOut)

  const [name, setName] = useState(profile?.name ?? '')
  const [hint, setHint] = useState(profile?.masterPasswordHint ?? '')
  const [saving, setSaving] = useState(false)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteStage, setDeleteStage] = useState<'confirm' | 'verify'>('confirm')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteCode, setDeleteCode] = useState('')
  const [deleting, setDeleting] = useState(false)

  const saveProfile = async () => {
    setSaving(true)
    try {
      await accountApi.updateProfile({ name, masterPasswordHint: hint })
      await refreshProfile()
      toast.success('Saved')
    } catch (error) {
      toast.error('Could not save', { description: (error as Error).message })
    } finally {
      setSaving(false)
    }
  }

  const startDeletion = async () => {
    try {
      await accountApi.deleteStart()
      setDeleteStage('verify')
      toast.success('Confirmation code sent to your email')
    } catch (error) {
      toast.error('Could not start deletion', { description: (error as Error).message })
    }
  }

  const confirmDeletion = async () => {
    setDeleting(true)
    try {
      const authHash = await proveMasterPassword(deletePassword)
      await accountApi.deleteConfirm(authHash, deleteCode)
      toast.success('Your account has been deleted')
      await signOut()
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : 'Could not delete the account',
      )
      setDeleting(false)
    }
  }

  if (!profile) return null

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Profile" description="Only your email is required." />
        <CardBody className="space-y-4 pt-4">
          <Field label="Email" hint="Sign-in identity and recovery address.">
            <Input value={profile.email} disabled readOnly />
          </Field>

          <Field label="Name" htmlFor="account-name">
            <Input
              id="account-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="What should we call you?"
              maxLength={100}
            />
          </Field>

          <Field
            label="Master password hint"
            htmlFor="account-hint"
            hint="Emailed to you on request. Never put the password itself here."
          >
            <Input
              id="account-hint"
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              maxLength={200}
            />
          </Field>

          <div className="flex justify-end">
            <Button onClick={saveProfile} loading={saving}>
              Save changes
            </Button>
          </div>
        </CardBody>
      </Card>

      {/*
        The plan lives on its own screen now. Deliberately NOT restated here from
        `profile.plan.tier`: that field is what the account BOUGHT, and the server
        separately resolves what it is still entitled to — a cancelled plan runs to the
        end of its period, a lapsed one drops to free. Printing the raw tier would show
        "Premium" to somebody whose subscription ended months ago.
      */}
      <Card>
        <CardHeader
          title="Plan & billing"
          description="Your subscription, renewal date and payment history."
        />
        <CardBody className="pt-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-raised p-4">
            <p className="text-secondary text-muted">
              Manage your plan, change how you are billed, or cancel.
            </p>
            <Link to="/vault/settings/billing">
              <Button variant="secondary" icon={<CreditCard className="size-4" />}>
                Open billing
              </Button>
            </Link>
          </div>
        </CardBody>
      </Card>

      <StorageMeter />

      <Card className="border-danger/25">
        <CardHeader
          title={<span className="text-danger">Delete account</span>}
          description="Removes your account and every item in it."
        />
        <CardBody className="space-y-4 pt-4">
          <div className="flex gap-3 rounded-xl border border-danger/25 bg-danger-soft p-4">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
            <p className="text-secondary leading-relaxed text-muted">
              This cannot be undone. Because your vault is encrypted with a key we never
              hold, we have no readable copy to restore — once it's gone, it's gone.{' '}
              <span className="text-fg">Export your vault first if you might want it.</span>
            </p>
          </div>

          <div className="flex justify-end">
            <Button variant="danger" onClick={() => setDeleteOpen(true)}>
              Delete my account
            </Button>
          </div>
        </CardBody>
      </Card>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open)
          if (!open) {
            setDeleteStage('confirm')
            setDeletePassword('')
            setDeleteCode('')
          }
        }}
        title={deleteStage === 'confirm' ? 'Delete your account?' : 'Confirm deletion'}
        description={
          deleteStage === 'confirm'
            ? 'We\'ll email you a confirmation code. You\'ll also need your master password.'
            : 'Enter the code we emailed you, and your master password.'
        }
        confirmLabel={deleteStage === 'confirm' ? 'Send code' : 'Delete permanently'}
        destructive
        loading={deleting}
        onConfirm={deleteStage === 'confirm' ? startDeletion : confirmDeletion}
      >
        {deleteStage === 'verify' && (
          <div className="space-y-4">
            <Field label="Code from your email">
              <CodeInput value={deleteCode} onChange={setDeleteCode} autoFocus />
            </Field>
            <Field label="Master password">
              <PasswordInput
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                autoComplete="current-password"
                revealLabel="master password"
              />
            </Field>
          </div>
        )}
      </ConfirmDialog>
    </div>
  )
}
