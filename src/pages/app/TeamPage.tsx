import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Building2, Clock, Crown, FolderLock, History, KeyRound, LogOut, Plus, Shield, Trash2, UserPlus,
} from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import {
  collectionsApi,
  teamApi,
  type Team,
  type TeamActivityEvent,
  type TeamFolder,
  type TeamMember,
} from '@/lib/api/endpoints'
import { encryptText } from '@/lib/crypto'
import { encryptItem } from '@/lib/vault/item-format'
import { wipe } from '@/lib/crypto/encoding'
import { createCollectionKey, reWrapCollectionKey, rotateKeyFor, wrapCollectionKeyFor } from '@/lib/vault/collections'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'
import { Badge, Card, CardBody, CardHeader, Separator, Skeleton } from '@/components/ui/surface'
import { Button, IconButton } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { Select } from '@/components/ui/controls'
import { ConfirmDialog, Dialog } from '@/components/ui/overlay'
import { formatDateTime } from '@/lib/utils'

/**
 * LisaVault Teams — /vault/team (2026-12-28; server: routes/team.routes.js).
 *
 * The crypto here is the family-sharing crypto, run per folder and per person:
 *   create folder  fresh key on THIS device, name encrypted under it, key wrapped to ME
 *   give access    my copy of the folder key re-wrapped to THEIR public key
 *   remove/revoke  their wrapped copy is deleted on the server, then the folder is
 *                  RE-KEYED here: new key, every item re-encrypted, wrapped to everyone
 *                  who should still have it. Removal alone does not un-know a key.
 * The server never sees a folder key, a folder name or an item.
 */

type AccessLevel = 'none' | 'view' | 'edit'

const ROLE_LABEL: Record<TeamMember['role'], string> = { owner: 'Owner', admin: 'Admin', member: 'Member' }
const STATUS: Record<TeamMember['status'], { label: string; tone: 'neutral' | 'warning' | 'success' }> = {
  invited: { label: 'Invited', tone: 'neutral' },
  accepted: { label: 'Needs confirming', tone: 'warning' },
  active: { label: 'Active', tone: 'success' },
}

const fail = (error: unknown) =>
  toast.error(error instanceof ApiError ? error.message : (error as Error)?.message ?? 'Something went wrong.')

export default function TeamPage() {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['team'], queryFn: teamApi.get })
  const myUserId = useSessionStore((s) => s.profile?.id ?? null)

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['team'] })
    await queryClient.invalidateQueries({ queryKey: ['collections'] })
    await queryClient.invalidateQueries({ queryKey: ['invitations'] })
    await useVaultStore.getState().sync(true)
  }

  if (query.isLoading) return <PageFrame><Skeleton className="h-64" /></PageFrame>
  if (query.isError) {
    return (
      <PageFrame>
        <Card><CardBody className="p-6 text-body text-muted">Could not load your team. Check your connection and reload.</CardBody></Card>
      </PageFrame>
    )
  }

  const team = query.data?.team ?? null
  if (!team && query.data?.canCreate === false) {
    return (
      <PageFrame>
        <Card><CardBody className="p-6 text-body text-muted">Teams is not available on your account yet.</CardBody></Card>
      </PageFrame>
    )
  }
  if (!team) return <PageFrame><StartTeam trialAvailable={query.data?.trialAvailable !== false} onDone={refresh} /></PageFrame>

  return (
    <PageFrame>
      <TeamView team={team} myUserId={myUserId} onChanged={refresh} />
    </PageFrame>
  )
}

function PageFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-4 p-5 sm:p-8">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-fg">
          <Building2 className="size-6 text-brand" /> Team
        </h1>
        <p className="mt-1 text-body text-muted">
          Share your firm’s logins in folders, choose who can see and who can change each one, and see who did what.
        </p>
      </div>
      {children}
    </div>
  )
}

// ── no team yet ────────────────────────────────────────────────────────────────

function StartTeam({ trialAvailable, onDone }: { trialAvailable: boolean; onDone: () => Promise<void> }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      const result = await teamApi.create(name.trim())
      toast.success(result.trialStarted ? 'Team created — your 14-day free trial has started' : 'Team created')
      await onDone()
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Start a team"
        description={trialAvailable
          ? 'Free for 14 days, for up to 5 people. No card needed. Everything you share keeps working when the trial ends.'
          : 'You have already used a free trial. You can create a team, then choose a plan to invite people.'}
      />
      <CardBody className="pt-4">
        <form onSubmit={create} className="flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1">
            <Field label="Team or company name" htmlFor="team-name" hint="Shown to the people you invite.">
              <Input id="team-name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required placeholder="Sharma & Associates" />
            </Field>
          </div>
          <Button type="submit" loading={busy} disabled={busy || name.trim().length < 2} icon={<Plus className="size-4" />}>
            Create team
          </Button>
        </form>
        <p className="mt-4 text-caption text-muted">
          Your own vault stays private — nobody in the team, and not us, can see it. <Link to="/pricing?for=business" className="underline hover:text-fg">Team pricing</Link>
        </p>
      </CardBody>
    </Card>
  )
}

// ── the team ───────────────────────────────────────────────────────────────────

function TeamView({ team, myUserId, onChanged }: { team: Team; myUserId: string | null; onChanged: () => Promise<void> }) {
  const vaultKey = useSessionStore((s) => s.vaultKey)
  const myKeys = useSessionStore((s) => s.keys)
  const protectedPrivateKey = myKeys?.protectedPrivateKey
  const myPublicKey = useSessionStore((s) => s.keys?.publicKey ?? null)
  const myPqPublicKey = useSessionStore((s) => s.keys?.pqPublicKey ?? null)
  const vaultCollections = useVaultStore((s) => s.collections)

  const manager = team.myRole === 'owner' || team.myRole === 'admin'
  const isOwner = team.myRole === 'owner'
  const folderName = (id: string) => vaultCollections.find((c) => c.id === id)?.name ?? 'Folder you are not in'
  const activeMembers = team.members.filter((m) => m.status === 'active' && m.userId)

  const [busy, setBusy] = useState<string | null>(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [confirming, setConfirming] = useState<TeamMember | null>(null)
  const [accessFor, setAccessFor] = useState<TeamFolder | null>(null)
  const [removing, setRemoving] = useState<TeamMember | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [closing, setClosing] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [newFolder, setNewFolder] = useState('')

  const run = async (key: string, work: () => Promise<unknown>, done?: string) => {
    setBusy(key)
    try {
      await work()
      if (done) toast.success(done)
      await onChanged()
    } catch (error) {
      fail(error)
    } finally {
      setBusy(null)
    }
  }

  /** My copy of a folder key, re-wrapped to a member. */
  const wrapFor = async (folder: TeamFolder, member: TeamMember) => {
    if (!vaultKey || !protectedPrivateKey) throw new Error('Unlock your vault first.')
    if (!folder.encryptedKey) throw new Error('You do not hold this folder’s key.')
    if (!member.publicKey) throw new Error(`${member.email} has no encryption key yet.`)
    return reWrapCollectionKey(folder.encryptedKey, myKeys!, vaultKey, member)
  }

  /**
   * Re-key a folder to exactly the people who still have access. New key made here,
   * every item re-encrypted, name re-encrypted; the server refuses a partial set.
   */
  const rekeyFolder = async (folderId: string) => {
    const fresh = await teamApi.get()
    const folder = fresh.team?.folders.find((f) => f.id === folderId)
    if (!folder?.holdsKey) throw new Error('You no longer hold this folder’s key — ask the owner to re-key it.')
    const keyOf = new Map((fresh.team?.members ?? []).map((m) => [m.userId, m.publicKey]))
    const pqKeyOf = new Map((fresh.team?.members ?? []).map((m) => [m.userId, m.pqPublicKey ?? null]))
    const people = (folder.access ?? []).map((a) => ({
      userId: a.userId,
      // My own key from my session — never from the list.
      publicKey: a.userId === myUserId ? myPublicKey : keyOf.get(a.userId) ?? null,
      pqPublicKey: a.userId === myUserId ? myPqPublicKey : pqKeyOf.get(a.userId) ?? null,
    }))
    await useVaultStore.getState().sync(true)
    const { key, keys, skipped } = await rotateKeyFor(people)
    const items = useVaultStore.getState().ciphers.filter((c) => c.collectionId === folderId)
    const ciphers = []
    for (const item of items) {
      // eslint-disable-next-line no-await-in-loop
      ciphers.push({ id: item.id, data: await encryptItem(item.data, key, { type: item.type, collectionId: folderId, previous: item.seal }) })
    }
    const name = await encryptText(folderName(folderId), key)
    await collectionsApi.rekey(folderId, { name, keys, ciphers })
    return { reEncrypted: ciphers.length, skipped: skipped.length }
  }

  const createFolder = () => run('new-folder', async () => {
    const label = newFolder.trim()
    if (!label) return
    if (!myPublicKey) throw new Error('Could not find your public key. Try reloading.')
    const { raw, key } = await createCollectionKey()
    try {
      const name = await encryptText(label, key)
      await teamApi.createFolder(name, await wrapCollectionKeyFor(raw, { publicKey: myPublicKey, pqPublicKey: myPqPublicKey }))
      setNewFolder('')
    } finally {
      wipe(raw)
    }
  }, 'Folder created')

  const removeMember = (member: TeamMember) => run(`remove-${member.id}`, async () => {
    const result = await teamApi.removeMember(member.id)
    setRemoving(null)
    let done = 0
    const left: string[] = []
    for (const folderId of result.foldersNeedingRekey) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await rekeyFolder(folderId)
        done += 1
      } catch {
        left.push(folderName(folderId))
      }
    }
    if (left.length) {
      toast.warning(`${member.email} was removed — re-lock ${left.length} folder${left.length === 1 ? '' : 's'}`, {
        description: `Could not re-key: ${left.join(', ')}. Use the key button on each folder, or ask the owner.`,
        duration: 14000,
      })
    } else {
      toast.success(`${member.email} was removed`, {
        description: done ? `${done} folder${done === 1 ? '' : 's'} re-locked with a new key.` : undefined,
      })
    }
  })

  const plan = team.plan
  const trialDaysLeft = plan.kind === 'trial' && plan.trialEndsAt
    ? Math.max(0, Math.ceil((new Date(plan.trialEndsAt).getTime() - Date.now()) / 86400000))
    : null

  // A member waiting for an admin sees only this.
  if (!team.myRole) {
    return (
      <Card>
        <CardHeader title={team.name} description="You have joined this team." />
        <CardBody className="pt-4 text-body text-muted">
          <p className="flex items-center gap-2"><Clock className="size-4" /> Waiting for an admin to confirm you and choose your folders. Shared items appear in your vault as soon as they do.</p>
        </CardBody>
      </Card>
    )
  }

  return (
    <>
      {/* overview */}
      <Card>
        <CardHeader
          title={team.name}
          description={`You are ${team.myRole === 'admin' ? 'an admin' : `the ${ROLE_LABEL[team.myRole].toLowerCase()}`} of this team.`}
          action={manager ? (
            <Button size="sm" variant="secondary" onClick={() => setRenaming(true)}>Rename</Button>
          ) : undefined}
        />
        <CardBody className="space-y-3 pt-4">
          <div className="flex flex-wrap gap-2">
            {plan.kind === 'trial' && <Badge tone={plan.inForce ? 'accent' : 'warning'}>
              {plan.inForce ? `Free trial · ${trialDaysLeft} day${trialDaysLeft === 1 ? '' : 's'} left` : 'Free trial ended'}
            </Badge>}
            {plan.kind !== 'trial' && <Badge tone={plan.inForce ? 'success' : 'warning'}>{plan.inForce ? 'Plan active' : 'Plan not active'}</Badge>}
            <Badge>{plan.seatsUsed} of {plan.seats} seats used</Badge>
          </div>
          {!plan.inForce && (
            <p className="rounded-lg border border-warning/25 bg-warning-soft px-3 py-2.5 text-secondary text-fg">
              Everything you already share keeps working. To invite people or add folders, choose a plan —{' '}
              <Link to="/pricing?for=business" className="underline">see Teams pricing</Link>.
            </p>
          )}
        </CardBody>
      </Card>

      {/* people */}
      <Card>
        <CardHeader
          title="People"
          description="Each person gets their own login and private vault. They see only the folders you give them."
          action={manager ? (
            <Button size="sm" icon={<UserPlus className="size-4" />} onClick={() => setInviteOpen(true)} disabled={!plan.inForce || plan.seatsUsed >= plan.seats}>
              Invite
            </Button>
          ) : undefined}
        />
        <CardBody className="space-y-3 pt-4">
          {team.members.map((member) => {
            const isMe = member.userId === myUserId
            return (
              <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-raised p-3.5">
                <div className="min-w-0">
                  <p className="truncate text-secondary text-fg">{member.email}{isMe && <span className="text-muted"> (you)</span>}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <Badge tone={member.role === 'owner' ? 'brand' : 'neutral'} icon={member.role === 'owner' ? <Crown className="size-3" /> : member.role === 'admin' ? <Shield className="size-3" /> : undefined}>
                      {ROLE_LABEL[member.role]}
                    </Badge>
                    <Badge tone={STATUS[member.status].tone}>{STATUS[member.status].label}</Badge>
                  </div>
                </div>
                {manager && !isMe && (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {member.status === 'accepted' && (
                      <Button size="sm" onClick={() => setConfirming(member)} disabled={!plan.inForce || !member.publicKey}>Confirm</Button>
                    )}
                    {isOwner && member.status === 'active' && member.role !== 'owner' && (
                      <Button size="sm" variant="ghost" loading={busy === `role-${member.id}`}
                        onClick={() => run(`role-${member.id}`, () => teamApi.changeRole(member.id, member.role === 'admin' ? 'member' : 'admin'), 'Role changed')}>
                        {member.role === 'admin' ? 'Make member' : 'Make admin'}
                      </Button>
                    )}
                    {isOwner && member.status === 'active' && member.role === 'admin' && (
                      <Button size="sm" variant="ghost" loading={busy === `transfer-${member.id}`}
                        onClick={() => run(`transfer-${member.id}`, () => teamApi.transfer(member.id), `${member.email} is now the owner`)}>
                        Make owner
                      </Button>
                    )}
                    {member.role !== 'owner' && (isOwner || member.role === 'member') && (
                      <Button size="sm" variant="ghost" onClick={() => setRemoving(member)}>Remove</Button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          {manager && team.members.some((m) => m.status === 'accepted') && (
            <p className="text-caption text-warning">
              Someone is waiting to be confirmed. Confirming is what gives them the keys to the folders you choose — until then they can see nothing.
            </p>
          )}
        </CardBody>
      </Card>

      {/* folders */}
      <Card>
        <CardHeader
          title="Shared folders"
          description="Each folder has its own key. Its name and everything inside are encrypted — we cannot read them."
        />
        <CardBody className="space-y-3 pt-4">
          {team.folders.length === 0 && <p className="text-body text-muted">No shared folders yet.</p>}
          {team.folders.map((folder) => {
            const items = useVaultStore.getState().ciphers.filter((c) => c.collectionId === folder.id && !c.deletedAt).length
            return (
              <div key={folder.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-raised p-3.5">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-secondary text-fg">
                    <FolderLock className="size-4 shrink-0 text-subtle" aria-hidden />
                    {folder.holdsKey ? folderName(folder.id) : 'A folder you are not in'}
                  </p>
                  <p className="mt-1 text-caption text-subtle">
                    {folder.holdsKey ? `${items} item${items === 1 ? '' : 's'} · ` : ''}
                    {folder.memberCount} {folder.memberCount === 1 ? 'person' : 'people'}
                    {folder.holdsKey && !folder.canEdit ? ' · view only for you' : ''}
                  </p>
                </div>
                {manager && folder.holdsKey && (
                  <div className="flex shrink-0 gap-1">
                    <Button size="sm" variant="secondary" onClick={() => setAccessFor(folder)}>Who can open it</Button>
                    <IconButton label="Re-lock with a new key" disabled={busy === `rekey-${folder.id}`}
                      onClick={() => run(`rekey-${folder.id}`, async () => {
                        const r = await rekeyFolder(folder.id)
                        toast.success('Folder re-locked', { description: `${r.reEncrypted} item${r.reEncrypted === 1 ? '' : 's'} re-encrypted with a new key.` })
                      })}>
                      <KeyRound className="size-4" />
                    </IconButton>
                    {items === 0 && (
                      <IconButton label="Delete empty folder" disabled={busy === `del-${folder.id}`}
                        onClick={() => run(`del-${folder.id}`, () => collectionsApi.remove(folder.id), 'Folder deleted')}>
                        <Trash2 className="size-4" />
                      </IconButton>
                    )}
                  </div>
                )}
              </div>
            )
          })}

          {manager && (
            <>
              <Separator />
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void createFolder() }}>
                <div className="min-w-48 flex-1">
                  <Field label="New folder" htmlFor="team-folder">
                    <Input id="team-folder" value={newFolder} onChange={(e) => setNewFolder(e.target.value)} placeholder="Client: Sharma Traders" />
                  </Field>
                </div>
                <Button type="submit" icon={<Plus className="size-4" />} loading={busy === 'new-folder'} disabled={!plan.inForce || !newFolder.trim()}>
                  Create
                </Button>
              </form>
              <p className="text-caption text-subtle">To put logins in a folder, open an item in your vault, choose Edit, and pick the folder under “Shared with”.</p>
            </>
          )}
        </CardBody>
      </Card>

      {manager && <ActivityCard folderName={folderName} />}

      {/* leave / close */}
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-secondary text-muted">
            {isOwner ? 'Closing the team is permanent. Delete its shared folders first.' : 'Leaving removes your access to the team’s folders.'}
          </p>
          {isOwner
            ? <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setClosing(true)}>Close team</Button>
            : <Button variant="ghost" icon={<LogOut className="size-4" />} onClick={() => setLeaving(true)}>Leave team</Button>}
        </CardBody>
      </Card>

      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} canInviteAdmin={isOwner} onDone={onChanged} />
      <RenameDialog open={renaming} onOpenChange={setRenaming} current={team.name} onDone={onChanged} />

      {confirming && (
        <ConfirmMemberDialog
          member={confirming}
          folders={team.folders.filter((f) => f.holdsKey)}
          folderName={folderName}
          onClose={() => setConfirming(null)}
          onConfirm={(choices) => run(`confirm-${confirming.id}`, async () => {
            const keys = []
            for (const [folderId, level] of Object.entries(choices)) {
              if (level === 'none') continue
              const folder = team.folders.find((f) => f.id === folderId)!
              // eslint-disable-next-line no-await-in-loop
              keys.push({ collectionId: folderId, encryptedKey: await wrapFor(folder, confirming), canEdit: level === 'edit' })
            }
            await teamApi.confirm(confirming.id, keys)
            setConfirming(null)
          }, `${confirming.email} is confirmed`)}
          busy={busy === `confirm-${confirming.id}`}
        />
      )}

      {accessFor && (
        <FolderAccessDialog
          folder={team.folders.find((f) => f.id === accessFor.id) ?? accessFor}
          name={folderName(accessFor.id)}
          members={activeMembers}
          myUserId={myUserId}
          busy={busy}
          onClose={() => setAccessFor(null)}
          onSet={(member, level, current) => run(`access-${member.id}`, async () => {
            const folder = team.folders.find((f) => f.id === accessFor.id) ?? accessFor
            if (level === 'none') {
              await teamApi.revokeAccess(folder.id, member.userId!)
              const r = await rekeyFolder(folder.id)
              toast.success(`${member.email} can no longer open this folder`, { description: `Re-locked with a new key (${r.reEncrypted} items).` })
              return
            }
            await teamApi.setAccess(folder.id, {
              userId: member.userId!,
              canEdit: level === 'edit',
              encryptedKey: current === 'none' ? await wrapFor(folder, member) : undefined,
            })
          })}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${removing?.email}?`}
        description={removing?.status === 'active'
          ? 'They lose access at once. Because they may have synced the folders already, every folder they could open is re-locked with a new key straight after — keep this page open until it finishes.'
          : 'Their invitation is withdrawn. They never had access to anything.'}
        confirmLabel="Remove"
        destructive
        loading={!!removing && busy === `remove-${removing.id}`}
        onConfirm={() => removing && void removeMember(removing)}
      />
      <ConfirmDialog
        open={closing}
        onOpenChange={setClosing}
        title="Close this team?"
        description="Everyone loses access to the team. This cannot be undone. Shared folders must be deleted first."
        confirmLabel="Close team"
        destructive
        loading={busy === 'close'}
        onConfirm={() => run('close', async () => { await teamApi.close(); setClosing(false) }, 'Team closed')}
      />
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title="Leave this team?"
        description="You lose access to the team’s shared folders. Your own vault is not affected."
        confirmLabel="Leave"
        destructive
        loading={busy === 'leave'}
        onConfirm={() => run('leave', async () => { await teamApi.leave(); setLeaving(false) }, 'You left the team')}
      />
    </>
  )
}

// ── dialogs ────────────────────────────────────────────────────────────────────

function InviteDialog({ open, onOpenChange, canInviteAdmin, onDone }: {
  open: boolean; onOpenChange: (open: boolean) => void; canInviteAdmin: boolean; onDone: () => Promise<void>
}) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'member' | 'admin'>('member')
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      await teamApi.invite(email.trim(), role)
      toast.success('Invitation sent', { description: 'Once they accept, confirm them here and choose their folders.' })
      setEmail('')
      setRole('member')
      onOpenChange(false)
      await onDone()
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Invite someone to the team"
      description="They will need a LisaVault account of their own (free). Their own vault stays private.">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Their email" htmlFor="team-invite-email">
          <Input id="team-invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </Field>
        {canInviteAdmin && (
          <Field label="Role">
            <Select label="Role" value={role} onValueChange={(v) => setRole(v as 'member' | 'admin')} className="w-full"
              options={[
                { value: 'member', label: 'Member — uses the folders they are given' },
                { value: 'admin', label: 'Admin — also invites people and manages folders' },
              ]} />
          </Field>
        )}
        <Button type="submit" fullWidth loading={busy}>Send invitation</Button>
      </form>
    </Dialog>
  )
}

function RenameDialog({ open, onOpenChange, current, onDone }: {
  open: boolean; onOpenChange: (open: boolean) => void; current: string; onDone: () => Promise<void>
}) {
  const [name, setName] = useState(current)
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Rename team">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try { await teamApi.rename(name.trim()); onOpenChange(false); await onDone() } catch (error) { fail(error) } finally { setBusy(false) }
      }}>
        <Field label="Team or company name" htmlFor="team-rename">
          <Input id="team-rename" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required />
        </Field>
        <Button type="submit" fullWidth loading={busy}>Save</Button>
      </form>
    </Dialog>
  )
}

const LEVEL_OPTIONS = [
  { value: 'none', label: 'No access' },
  { value: 'view', label: 'View only' },
  { value: 'edit', label: 'Can edit' },
]

function ConfirmMemberDialog({ member, folders, folderName, onClose, onConfirm, busy }: {
  member: TeamMember
  folders: TeamFolder[]
  folderName: (id: string) => string
  onClose: () => void
  onConfirm: (choices: Record<string, AccessLevel>) => void
  busy: boolean
}) {
  const [choices, setChoices] = useState<Record<string, AccessLevel>>(
    () => Object.fromEntries(folders.map((f) => [f.id, 'none' as AccessLevel])),
  )
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={`Confirm ${member.email}`} size="lg"
      description="Choose the folders they can open. You can change this any time.">
      <div className="space-y-3">
        {folders.length === 0 && <p className="text-body text-muted">There are no folders yet — they will join with access to nothing, and you can give them folders later.</p>}
        {folders.map((folder) => (
          <div key={folder.id} className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-secondary text-fg"><FolderLock className="size-4 text-subtle" />{folderName(folder.id)}</span>
            <Select label={`Access to ${folderName(folder.id)}`} value={choices[folder.id]} options={LEVEL_OPTIONS}
              onValueChange={(v) => setChoices((c) => ({ ...c, [folder.id]: v as AccessLevel }))} className="w-40" />
          </div>
        ))}
        <Button fullWidth loading={busy} onClick={() => onConfirm(choices)}>Confirm</Button>
      </div>
    </Dialog>
  )
}

function FolderAccessDialog({ folder, name, members, myUserId, busy, onClose, onSet }: {
  folder: TeamFolder
  name: string
  members: TeamMember[]
  myUserId: string | null
  busy: string | null
  onClose: () => void
  onSet: (member: TeamMember, level: AccessLevel, current: AccessLevel) => void
}) {
  const levelOf = (member: TeamMember): AccessLevel => {
    const row = folder.access?.find((a) => a.userId === member.userId)
    return !row ? 'none' : row.canEdit ? 'edit' : 'view'
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} title={`Who can open “${name}”`} size="lg"
      description="Taking someone out re-locks the folder with a new key, so keep this open until it finishes.">
      <div className="space-y-3">
        {members.map((member) => {
          const current = levelOf(member)
          const isMe = member.userId === myUserId
          return (
            <div key={member.id} className="flex flex-wrap items-center justify-between gap-3">
              <span className="min-w-0 truncate text-secondary text-fg">{member.email}{isMe && <span className="text-muted"> (you)</span>}</span>
              {isMe ? (
                <Badge>{current === 'edit' ? 'Can edit' : current === 'view' ? 'View only' : 'No access'}</Badge>
              ) : (
                <Select label={`Access for ${member.email}`} value={current} options={LEVEL_OPTIONS} className="w-40"
                  onValueChange={(v) => v !== current && onSet(member, v as AccessLevel, current)} />
              )}
              {busy === `access-${member.id}` && <span className="text-caption text-muted">Saving…</span>}
            </div>
          )
        })}
      </div>
    </Dialog>
  )
}

// ── activity ───────────────────────────────────────────────────────────────────

const EVENT_TEXT: Record<string, string> = {
  team_created: 'created the team',
  team_renamed: 'renamed the team',
  member_invited: 'invited',
  member_joined: 'accepted the invitation',
  member_confirmed: 'confirmed',
  member_removed: 'removed',
  member_left: 'left the team',
  role_changed: 'changed the role of',
  invite_declined: 'declined the invitation',
  folder_created: 'created a folder',
  folder_renamed: 'renamed a folder',
  folder_deleted: 'deleted a folder',
  folder_rekeyed: 're-locked a folder with a new key',
  access_granted: 'gave folder access to',
  access_changed: 'changed folder access for',
  access_revoked: 'took folder access away from',
  item_created: 'added an item',
  item_updated: 'changed an item',
  item_moved_in: 'moved an item into a folder',
  item_moved_out: 'moved an item out of a folder',
  item_deleted: 'moved an item to trash',
  item_restored: 'restored an item',
  item_purged: 'deleted an item for good',
  item_viewed: 'opened an item',
  item_copied: 'copied from an item',
}

const DETAIL_TEXT: Record<string, string> = {
  can_edit: '(can edit)', view_only: '(view only)', admin: '— admin', member: '— member', owner: '— owner',
  password: '— password', username: '— username', card_number: '— card number', security_code: '— security code',
  pan: '— PAN', aadhaar: '— Aadhaar', passport: '— passport', other_field: '— a field',
}

function ActivityCard({ folderName }: { folderName: (id: string) => string }) {
  const [pages, setPages] = useState<TeamActivityEvent[][]>([])
  const [loadingMore, setLoadingMore] = useState(false)
  const first = useQuery({ queryKey: ['team', 'activity'], queryFn: () => teamApi.activity() })
  const itemName = (id: string | null) => {
    if (!id) return null
    return useVaultStore.getState().ciphers.find((c) => c.id === id)?.data.name ?? null
  }
  const events = useMemo(() => [...(first.data?.events ?? []), ...pages.flat()], [first.data, pages])
  const last = events[events.length - 1]

  return (
    <Card>
      <CardHeader title="Activity" description="Who did what in the team. “Opened” and “copied” are reported by the app — the server cannot see a password being read." />
      <CardBody className="pt-4">
        {first.isLoading && <Skeleton className="h-24" />}
        {first.data && events.length === 0 && <p className="text-body text-muted">Nothing yet.</p>}
        <ul className="divide-y divide-border">
          {events.map((e) => {
            // Item and folder names are decrypted HERE, on your device — the log holds only ids.
            const item = itemName(e.cipherId)
            return (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                <span className="min-w-0 text-secondary text-fg">
                  <span className="font-medium">{e.actorEmail ?? 'Someone'}</span>{' '}
                  {EVENT_TEXT[e.event] ?? e.event}
                  {e.targetEmail && <> <span className="font-medium">{e.targetEmail}</span></>}
                  {item && <> “{item}”</>}
                  {!item && e.collectionId && e.event.startsWith('folder') && <> “{folderName(e.collectionId)}”</>}
                  {e.detail && DETAIL_TEXT[e.detail] && <span className="text-muted"> {DETAIL_TEXT[e.detail]}</span>}
                  {e.source === 'client' && <Badge className="ml-2">reported by app</Badge>}
                </span>
                <span className="flex items-center gap-1 text-caption text-subtle"><History className="size-3" />{formatDateTime(e.createdAt)}</span>
              </li>
            )
          })}
        </ul>
        {last && events.length >= 50 && (
          <Button variant="ghost" size="sm" className="mt-3" loading={loadingMore} onClick={async () => {
            setLoadingMore(true)
            try { const next = await teamApi.activity(last.createdAt); setPages((p) => [...p, next.events]) } catch (error) { fail(error) } finally { setLoadingMore(false) }
          }}>Show older</Button>
        )}
        <p className="mt-3 text-caption text-subtle">Entries are kept for 2 years. Item and folder names are shown from your own device — the log itself holds none.</p>
      </CardBody>
    </Card>
  )
}
