import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Clock, LifeBuoy, ShieldAlert, UserPlus } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import { emergencyApi, FEATURE, type EmergencyContact } from '@/lib/api/endpoints'
import { deriveRawVaultKey } from '@/lib/crypto/keys'
import { accountKdf } from '@/lib/crypto/kdf'
import { wipe } from '@/lib/crypto/encoding'
import { describeWait, wrapVaultKeyFor } from '@/lib/vault/emergency'
import { useSessionStore } from '@/stores/session'
import { UpgradeGate } from '@/components/billing/UpgradeGate'
import { Badge, Card, CardBody, CardHeader, Separator, Skeleton } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'
import { Field, Input, PasswordInput } from '@/components/ui/field'
import { Select } from '@/components/ui/controls'
import { ConfirmDialog, Dialog } from '@/components/ui/overlay'

/**
 * Emergency access — both sides of it.
 *
 * "People you trust" is what you have set up for yourself. "Vaults you can reach" is
 * where somebody else has named you. They are genuinely different jobs, so they get
 * different sections rather than one list with a role column.
 */

const STATUS_COPY: Record<string, { label: string; tone: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' }> = {
  invited: { label: 'Invitation sent', tone: 'neutral' },
  accepted: { label: 'Needs your confirmation', tone: 'warning' },
  active: { label: 'Active', tone: 'success' },
  requested: { label: 'Access requested', tone: 'danger' },
  granted: { label: 'Access granted', tone: 'danger' },
}

export function EmergencySettings() {
  const profile = useSessionStore((state) => state.profile)
  const keys = useSessionStore((state) => state.keys)
  const queryClient = useQueryClient()

  const [inviteOpen, setInviteOpen] = useState(false)
  const [invite, setInvite] = useState({ email: '', accessLevel: 'view' as const, waitDays: '7' })
  const [confirming, setConfirming] = useState<EmergencyContact | null>(null)
  const [masterPassword, setMasterPassword] = useState('')
  const [removing, setRemoving] = useState<EmergencyContact | null>(null)

  const list = useQuery({ queryKey: ['emergency'], queryFn: emergencyApi.list })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['emergency'] })

  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : 'Something went wrong.')

  const sendInvite = useMutation({
    mutationFn: () =>
      emergencyApi.invite({
        email: invite.email,
        accessLevel: invite.accessLevel,
        waitDays: Number(invite.waitDays),
      }),
    onSuccess: () => {
      toast.success('Invitation sent', {
        description: 'They will need a LisaVault account to accept.',
      })
      setInviteOpen(false)
      setInvite({ email: '', accessLevel: 'view', waitDays: '7' })
      void refresh()
    },
    onError: fail,
  })

  /**
   * The confirm step: derive the vault key from the master password, wrap it to the
   * contact's public key, upload. The password is required because the session's vault
   * key is non-extractable — and because handing somebody a route into your vault
   * should cost proving you are still you.
   */
  const confirmContact = useMutation({
    mutationFn: async () => {
      if (!confirming || !profile || !keys) throw new Error('Not ready.')
      if (!confirming.granteePublicKey) throw new Error('That contact has not accepted yet.')

      const raw = await deriveRawVaultKey(
        profile.email,
        masterPassword,
        keys.protectedSymmetricKey,
        accountKdf(profile.kdf),
      )
      try {
        const wrapped = await wrapVaultKeyFor(raw, { publicKey: confirming.granteePublicKey, pqPublicKey: confirming.granteePqPublicKey ?? null })
        await emergencyApi.confirm(confirming.id, wrapped)
      } finally {
        // The one copy of the raw key in this tab. Gone whether or not the upload worked.
        wipe(raw)
      }
    },
    onSuccess: () => {
      toast.success('Emergency access is active')
      setConfirming(null)
      setMasterPassword('')
      void refresh()
    },
    onError: (error) => {
      // A wrong master password fails at decryptBytes, which is indistinguishable from
      // a corrupt record — say the likely thing rather than the technical one.
      toast.error(
        error instanceof ApiError ? error.message : 'That master password did not work.',
      )
    },
  })

  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'reject' | 'approve' | 'request' }) =>
      action === 'reject' ? emergencyApi.reject(id)
      : action === 'approve' ? emergencyApi.approve(id)
      : emergencyApi.request(id),
    onSuccess: (result, { action }) => {
      if (action === 'request') {
        const notified = (result as { ownerNotified?: boolean }).ownerNotified
        toast.success('Request sent', {
          description: notified
            ? 'They have been emailed and can refuse before the waiting period ends.'
            : 'We could not email them — they may not know. Contact them another way.',
        })
      } else {
        toast.success(action === 'reject' ? 'Request refused' : 'Access granted')
      }
      void refresh()
    },
    onError: fail,
  })

  const remove = useMutation({
    mutationFn: (id: string) => emergencyApi.remove(id),
    onSuccess: (result) => {
      if (result.alreadyHadAccess) {
        toast.warning('Removed — but they already had the key', {
          description:
            'Revoking stops future access. It cannot un-know what they already hold. '
            + 'Change the passwords that matter.',
          duration: 12000,
        })
      } else {
        toast.success('Emergency contact removed')
      }
      setRemoving(null)
      void refresh()
    },
    onError: fail,
  })

  const trusted = list.data?.trusted ?? []
  const trustedBy = list.data?.trustedBy ?? []
  // The server's answer for THIS account's plan. When it is false the contacts already set
  // up stay visible — and removable — but are paused; only adding/confirming needs a plan.
  // Hiding them behind the paywall (as before) left a lapsed owner unable to see or remove
  // a contact who could still act.
  const enabled = list.data?.enabled === true
  const anyPaused = trusted.some((contact) => contact.paused)

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="People you trust"
          description="Someone who can reach your vault if you cannot — after a waiting period you set, during which you can refuse."
          action={
            enabled && (
              <Button size="sm" icon={<UserPlus className="size-4" />} onClick={() => setInviteOpen(true)}>
                Add a contact
              </Button>
            )
          }
        />
        <CardBody className="space-y-3 pt-4">
            {list.isLoading && <Skeleton className="h-20" />}

            {anyPaused && (
              <div className="flex items-start gap-2.5 rounded-lg border border-warning/25 bg-warning-soft px-3 py-2.5">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                <p className="text-secondary text-fg">
                  <strong>Paused.</strong> Your Premium plan has ended, so these contacts cannot accept
                  or request access right now. Nothing is deleted — it all resumes when you renew. You
                  can still refuse a request or remove a contact.
                </p>
              </div>
            )}

            {!list.isLoading && enabled && trusted.length === 0 && (
              <p className="text-secondary text-muted">
                Nobody yet. If you lose your master password and your Recovery Kit, there
                is no other way in — this is the safety net for that.
              </p>
            )}

            <div className="space-y-3">
              {trusted.map((contact) => (
                <div key={contact.id} className="rounded-lg border border-border bg-raised p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-secondary text-fg">{contact.email}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge tone={STATUS_COPY[contact.status]?.tone ?? 'neutral'}>
                          {STATUS_COPY[contact.status]?.label ?? contact.status}
                        </Badge>
                        {contact.paused && <Badge tone="warning">Paused</Badge>}
                        <span className="text-caption text-subtle">
                          {contact.accessLevel === 'takeover' ? 'Can take over the account' : 'Can read the vault'}
                          {' · '}
                          {contact.waitDays}-day wait
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 gap-2">
                      {contact.status === 'accepted' && enabled && (
                        <Button size="sm" onClick={() => setConfirming(contact)}>
                          Confirm
                        </Button>
                      )}
                      {contact.status === 'requested' && (
                        <>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => act.mutate({ id: contact.id, action: 'reject' })}
                          >
                            Refuse
                          </Button>
                          {enabled && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => act.mutate({ id: contact.id, action: 'approve' })}
                            >
                              Allow now
                            </Button>
                          )}
                        </>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setRemoving(contact)}>
                        Remove
                      </Button>
                    </div>
                  </div>

                  {contact.status === 'requested' && (
                    <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2.5">
                      <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                      <p className="text-secondary text-fg">
                        They have asked for access. If you do nothing they can open your
                        vault — <strong>{describeWait(contact.availableAt)}</strong>. Refuse
                        it if this was not expected.
                      </p>
                    </div>
                  )}

                  {contact.status === 'accepted' && (
                    <p className="text-caption mt-2.5 text-warning">
                      They accepted, but nothing is active until you confirm — that is the
                      step that encrypts your vault key to their key.
                    </p>
                  )}
                </div>
              ))}
            </div>

            {/* Only ADDING needs a plan. With nothing set up this is the whole card. */}
            {!list.isLoading && !enabled && (
              <UpgradeGate feature={FEATURE.EMERGENCY_ACCESS}>
                <></>
              </UpgradeGate>
            )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Vaults you can reach"
          description="Where somebody has named you as their emergency contact."
        />
        <CardBody className="pt-4">
          {trustedBy.length === 0 && (
            <p className="text-secondary text-muted">Nobody has named you yet.</p>
          )}
          <div className="space-y-3">
            {trustedBy.map((contact) => (
              <div key={contact.id} className="rounded-lg border border-border bg-raised p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-secondary text-fg">{contact.grantorEmail}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <Badge tone={STATUS_COPY[contact.status]?.tone ?? 'neutral'}>
                        {STATUS_COPY[contact.status]?.label ?? contact.status}
                      </Badge>
                      {contact.paused && <Badge tone="warning">Paused</Badge>}
                      {contact.status === 'requested' && (
                        <span className="text-caption flex items-center gap-1 text-subtle">
                          <Clock className="size-3" aria-hidden />
                          {describeWait(contact.availableAt)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 gap-2">
                    {contact.status === 'active' && !contact.paused && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<LifeBuoy className="size-4" />}
                        onClick={() => act.mutate({ id: contact.id, action: 'request' })}
                      >
                        Request access
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setRemoving(contact)}>
                      Remove
                    </Button>
                  </div>
                </div>

                {contact.paused ? (
                  <p className="text-caption mt-2.5 text-muted">
                    Paused — their plan has ended. Access resumes if they renew.
                  </p>
                ) : contact.status === 'requested' && (
                  <p className="text-caption mt-2.5 text-muted">
                    They have been emailed and can refuse until then.
                  </p>
                )}
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      {/* invite */}
      <Dialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        title="Add an emergency contact"
        description="They will need a LisaVault account, because your vault key is encrypted to theirs."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            sendInvite.mutate()
          }}
        >
          <Field label="Their email" htmlFor="emergency-email">
            <Input
              id="emergency-email"
              type="email"
              value={invite.email}
              onChange={(event) => setInvite({ ...invite, email: event.target.value })}
              required
              autoFocus
            />
          </Field>

          <Field label="What they can do" htmlFor="emergency-level">
            <Select
              label="Access level"
              value={invite.accessLevel}
              onValueChange={(value) =>
                setInvite({ ...invite, accessLevel: value as typeof invite.accessLevel })
              }
              options={[
                { value: 'view', label: 'Read the vault' },
                { value: 'takeover', label: 'Take over the account' },
              ]}
            />
          </Field>

          <Field
            label="Waiting period"
            htmlFor="emergency-wait"
            hint="How long you have to refuse after they ask. This is your only protection, so do not set it shorter than you would take to notice an email."
          >
            <Select
              label="Waiting period"
              value={invite.waitDays}
              onValueChange={(value) => setInvite({ ...invite, waitDays: value })}
              options={[
                { value: '1', label: '1 day' },
                { value: '3', label: '3 days' },
                { value: '7', label: '7 days' },
                { value: '14', label: '14 days' },
                { value: '30', label: '30 days' },
              ]}
            />
          </Field>

          <Button type="submit" fullWidth loading={sendInvite.isPending}>
            Send invitation
          </Button>
        </form>
      </Dialog>

      {/* confirm — needs the master password */}
      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) {
            setConfirming(null)
            setMasterPassword('')
          }
        }}
        title="Confirm emergency access"
        description={`Your vault key will be encrypted to ${confirming?.email}'s key. Nobody else — including us — can read it.`}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            confirmContact.mutate()
          }}
        >
          <Field
            label="Your master password"
            htmlFor="emergency-master"
            hint="Needed to unwrap your own vault key. It never leaves this device."
          >
            <PasswordInput
              id="emergency-master"
              value={masterPassword}
              onChange={(event) => setMasterPassword(event.target.value)}
              required
              autoFocus
            />
          </Field>
          <Separator />
          <p className="text-caption text-muted">
            After the waiting period, {confirming?.email} will be able to{' '}
            {confirming?.accessLevel === 'takeover' ? 'take over your account' : 'read your vault'}
            {' '}unless you refuse. Once they have done so, removing them stops future access
            but cannot undo it.
          </p>
          <Button type="submit" fullWidth loading={confirmContact.isPending}>
            Confirm access
          </Button>
        </form>
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Remove this emergency contact?"
        description={
          removing?.status === 'granted'
            ? 'They have already been granted access and hold your vault key. Removing them '
              + 'stops any future access — it cannot un-know what they already have. Change '
              + 'the passwords that matter.'
            : 'They will no longer be able to request access to this vault.'
        }
        confirmLabel="Remove"
        destructive
        loading={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id)}
      />
    </div>
  )
}
