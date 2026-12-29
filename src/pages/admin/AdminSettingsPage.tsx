import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { KeyRound, MonitorSmartphone, UserPlus } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import { adminAuthApi } from '@/lib/api/admin-endpoints'
import { useAdminSessionStore } from '@/stores/admin-session'
import { Badge, Card, CardBody, CardHeader, Separator, Skeleton } from '@/components/ui/surface'
import { Button } from '@/components/ui/button'
import { Field, Input, PasswordInput } from '@/components/ui/field'
import { Select } from '@/components/ui/controls'
import { ConfirmDialog } from '@/components/ui/overlay'
import { PageHeading } from '@/components/admin/AdminShell'
import { istDateTime, since } from '@/components/admin/format'

/**
 * Console settings: this operator's own credentials and devices, plus — for an owner —
 * everyone else's access.
 *
 * A new operator is created with a password and no authenticator. Their first sign-in
 * hands back an enrolment token that reaches the 2FA setup routes and nothing else, so
 * the console stays unreadable to them until they enrol. That is why there is no "skip
 * 2FA" control anywhere on this page: there is nothing to skip.
 */
export default function AdminSettingsPage() {
  const admin = useAdminSessionStore((state) => state.admin)
  const applySession = useAdminSessionStore((state) => state.applySession)
  const signOut = useAdminSessionStore((state) => state.signOut)
  const queryClient = useQueryClient()

  const isOwner = admin?.role === 'owner'

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmRevoke, setConfirmRevoke] = useState(false)

  const [invite, setInvite] = useState({ email: '', name: '', role: 'analyst', password: '' })

  const sessions = useQuery({ queryKey: ['admin', 'sessions'], queryFn: adminAuthApi.sessions })
  const admins = useQuery({
    queryKey: ['admin', 'admins'],
    queryFn: adminAuthApi.listAdmins,
    enabled: isOwner,
  })

  const changePassword = useMutation({
    mutationFn: () => adminAuthApi.changePassword(currentPassword, newPassword),
    onSuccess: (session) => {
      // The server rotated the security stamp and revoked every session, including this
      // browser's — so the replacement token pair MUST be applied or the next request
      // signs the operator out of a password change they just completed successfully.
      applySession(session)
      setCurrentPassword('')
      setNewPassword('')
      toast.success('Password changed. Every other console session was signed out.')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'sessions'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not change the password.')
    },
  })

  const revokeAll = useMutation({
    mutationFn: adminAuthApi.revokeAllSessions,
    onSuccess: async () => {
      // Including this one — "sign out everywhere" that spares the browser you are
      // holding is not what the words say.
      toast.success('Signed out everywhere.')
      await signOut()
    },
  })

  const createAdmin = useMutation({
    mutationFn: () => adminAuthApi.createAdmin(invite),
    onSuccess: () => {
      toast.success(`${invite.email} can now sign in and enrol an authenticator.`)
      setInvite({ email: '', name: '', role: 'analyst', password: '' })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'admins'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not create the operator.')
    },
  })

  const updateAdmin = useMutation({
    mutationFn: (payload: { id: string; body: Parameters<typeof adminAuthApi.updateAdmin>[1] }) =>
      adminAuthApi.updateAdmin(payload.id, payload.body),
    onSuccess: () => {
      toast.success('Operator updated.')
      void queryClient.invalidateQueries({ queryKey: ['admin', 'admins'] })
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Could not update the operator.')
    },
  })

  return (
    <>
      <PageHeading title="Settings" description="Your console credentials, devices and access." />

      <Card>
        <CardHeader
          title="Change your password"
          description="Signs out every other console session, including your other devices."
        />
        <CardBody>
          <form
            className="grid max-w-md gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              changePassword.mutate()
            }}
          >
            <Field label="Current password" htmlFor="admin-current-password">
              <PasswordInput
                id="admin-current-password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
            </Field>
            <Field label="New password" htmlFor="admin-new-password" hint="At least 12 characters.">
              <PasswordInput
                id="admin-new-password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                minLength={12}
              />
            </Field>
            <div>
              <Button type="submit" icon={<KeyRound className="size-4" />} loading={changePassword.isPending}>
                Change password
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader
          title="Your console sessions"
          description="Sessions expire after 12 hours, or 60 minutes of inactivity, whichever comes first."
          action={
            <Button size="sm" variant="secondary" onClick={() => setConfirmRevoke(true)}>
              Sign out everywhere
            </Button>
          }
        />
        <CardBody className="space-y-3">
          {sessions.isLoading && <Skeleton className="h-20" />}
          {sessions.data?.sessions.length === 0 && (
            <p className="text-secondary text-muted">No other sessions.</p>
          )}
          {sessions.data?.sessions.map((session) => (
            <div key={session.id} className="text-secondary flex items-start gap-2.5">
              <MonitorSmartphone className="mt-0.5 size-4 shrink-0 text-subtle" aria-hidden />
              <div>
                <p className="text-fg">{session.ip || 'Address not recorded'}</p>
                <p className="text-caption text-subtle">
                  Started {istDateTime(session.createdAt)} · last used {since(session.lastUsedAt)}
                </p>
              </div>
            </div>
          ))}
        </CardBody>
      </Card>

      {isOwner && (
        <Card className="mt-4">
          <CardHeader
            title="Operators"
            description="Owners can do everything. Analysts get read-only analytics with masked email addresses."
          />
          <CardBody className="space-y-5">
            {admins.isLoading && <Skeleton className="h-24" />}
            <div className="space-y-3">
              {admins.data?.admins.map((operator) => (
                <div
                  key={operator.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3 last:border-0"
                >
                  <div className="min-w-0">
                    <p className="text-secondary text-fg">{operator.email}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge tone={operator.role === 'owner' ? 'brand' : 'neutral'}>
                        {operator.role}
                      </Badge>
                      {operator.twoFactorEnabled ? (
                        <Badge tone="success">2FA enrolled</Badge>
                      ) : (
                        <Badge tone="warning">Awaiting 2FA enrolment</Badge>
                      )}
                      {!operator.isActive && <Badge tone="danger">Disabled</Badge>}
                    </div>
                  </div>
                  {operator.id !== admin?.id && (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          updateAdmin.mutate({ id: operator.id, body: { resetTwoFactor: true } })
                        }
                      >
                        Reset authenticator
                      </Button>
                      <Button
                        size="sm"
                        variant={operator.isActive ? 'danger' : 'secondary'}
                        onClick={() =>
                          updateAdmin.mutate({
                            id: operator.id,
                            body: { isActive: !operator.isActive },
                          })
                        }
                      >
                        {operator.isActive ? 'Disable' : 'Enable'}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <Separator />

            <form
              className="grid max-w-md gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                createAdmin.mutate()
              }}
            >
              <p className="text-secondary font-medium text-fg">Add an operator</p>
              <Field label="Email" htmlFor="new-operator-email">
                <Input
                  id="new-operator-email"
                  type="email"
                  value={invite.email}
                  onChange={(event) => setInvite({ ...invite, email: event.target.value })}
                  required
                />
              </Field>
              <Field label="Name" htmlFor="new-operator-name">
                <Input
                  id="new-operator-name"
                  value={invite.name}
                  onChange={(event) => setInvite({ ...invite, name: event.target.value })}
                />
              </Field>
              <Field label="Role">
                <Select
                  label="Role"
                  value={invite.role}
                  onValueChange={(value) => setInvite({ ...invite, role: value })}
                  options={[
                    { value: 'analyst', label: 'Analyst — read only, masked emails' },
                    { value: 'owner', label: 'Owner — full control' },
                  ]}
                />
              </Field>
              <Field
                label="Temporary password"
                htmlFor="new-operator-password"
                hint="At least 12 characters. Give it to them out of band; they enrol an authenticator on first sign-in."
              >
                <PasswordInput
                  id="new-operator-password"
                  value={invite.password}
                  onChange={(event) => setInvite({ ...invite, password: event.target.value })}
                  required
                  minLength={12}
                />
              </Field>
              <div>
                <Button
                  type="submit"
                  icon={<UserPlus className="size-4" />}
                  loading={createAdmin.isPending}
                >
                  Create operator
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        open={confirmRevoke}
        onOpenChange={setConfirmRevoke}
        title="Sign out of every console session?"
        description="Including this one. You will be returned to the sign-in screen."
        confirmLabel="Sign out everywhere"
        destructive
        onConfirm={() => {
          setConfirmRevoke(false)
          revokeAll.mutate()
        }}
      />
    </>
  )
}
