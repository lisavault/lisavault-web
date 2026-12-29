import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FolderLock, KeyRound, Plus, UserPlus, Users } from 'lucide-react'

import { ApiError } from '@/lib/api/client'
import {
  collectionsApi,
  familyApi,
  FEATURE,
  type FamilyMember,
  type SharedCollection,
} from '@/lib/api/endpoints'
import { encryptText } from '@/lib/crypto'
import { encryptItem } from '@/lib/vault/item-format'
import {
  createCollectionKey,
  reWrapCollectionKey,
  rotateKeyFor,
  wrapCollectionKeyFor,
} from '@/lib/vault/collections'
import { wipe } from '@/lib/crypto/encoding'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'
import { UpgradeGate } from '@/components/billing/UpgradeGate'
import { Badge, Card, CardBody, CardHeader, Separator, Skeleton } from '@/components/ui/surface'
import { Button, IconButton } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { ConfirmDialog, Dialog } from '@/components/ui/overlay'

/**
 * Family and shared collections.
 *
 * Two flows here do real cryptography rather than just calling an endpoint, and both
 * are the reason this screen is not a simple CRUD list:
 *
 *   confirm  a newly accepted member needs their OWN wrapped copy of every collection
 *            key, produced here from mine. Until it happens they are in the list and
 *            can read nothing.
 *   rekey    after somebody leaves, the collection key is rotated and every item in it
 *            re-encrypted. Removing a member alone does not un-know what they saw.
 */

const STATUS: Record<string, { label: string; tone: 'neutral' | 'warning' | 'success' }> = {
  invited: { label: 'Invited', tone: 'neutral' },
  accepted: { label: 'Needs confirming', tone: 'warning' },
  active: { label: 'Active', tone: 'success' },
}

export function FamilySettings() {
  const queryClient = useQueryClient()
  const vaultKey = useSessionStore((state) => state.vaultKey)
  const myKeys = useSessionStore((state) => state.keys)
  const protectedPrivateKey = myKeys?.protectedPrivateKey
  // MY public key, from my own session — never from the family list.
  const myPublicKey = useSessionStore((state) => state.keys?.publicKey ?? null)
  const myPqPublicKey = useSessionStore((state) => state.keys?.pqPublicKey ?? null)
  const ciphers = useVaultStore((state) => state.ciphers)
  const syncVault = useVaultStore((state) => state.sync)

  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [newCollection, setNewCollection] = useState('')
  const [removing, setRemoving] = useState<FamilyMember | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const family = useQuery({ queryKey: ['family'], queryFn: familyApi.get })
  const collections = useQuery({ queryKey: ['collections'], queryFn: collectionsApi.list })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['family'] })
    void queryClient.invalidateQueries({ queryKey: ['collections'] })
    void syncVault(true)
  }

  const fail = (error: unknown) =>
    toast.error(error instanceof ApiError ? error.message : (error as Error)?.message ?? 'Something went wrong.')

  const start = useMutation({
    mutationFn: familyApi.create,
    onSuccess: () => {
      toast.success('Family created')
      refresh()
    },
    onError: fail,
  })

  const invite = useMutation({
    mutationFn: () => familyApi.invite(inviteEmail),
    onSuccess: () => {
      toast.success('Invitation sent', { description: 'They will need a LisaVault account.' })
      setInviteOpen(false)
      setInviteEmail('')
      refresh()
    },
    onError: fail,
  })

  /**
   * Give a newly accepted member their own wrapped copy of every collection key.
   *
   * All or nothing: the server refuses a partial set, because a member who can see some
   * shared items and silently not others has no way to know why.
   */
  const confirmMember = async (member: FamilyMember) => {
    if (!vaultKey || !protectedPrivateKey || !member.publicKey) return
    setBusy(member.id)
    try {
      const mine = (collections.data?.collections ?? []).filter((c) => c.kind !== 'team')
      const keys = []
      for (const collection of mine) {
        if (!collection.encryptedKey) {
          throw new Error('You do not hold a key for every collection — ask another member to confirm.')
        }
        keys.push({
          collectionId: collection.id,
          // eslint-disable-next-line no-await-in-loop
          encryptedKey: await reWrapCollectionKey(
            collection.encryptedKey, myKeys!, vaultKey, member,
          ),
        })
      }
      await familyApi.confirmMember(member.id, keys)
      toast.success(`${member.email} can now see shared collections`)
      refresh()
    } catch (error) {
      fail(error)
    } finally {
      setBusy(null)
    }
  }

  /** A new collection: fresh key, name encrypted under it, key wrapped to me. */
  const createCollection = async () => {
    if (!vaultKey) return
    const label = newCollection.trim()
    if (!label) return

    // 🔴 The new collection key is wrapped to the CREATOR — so it must be the creator's own
    // public key, taken from their session. It used to come from the family list, which
    // only carried keys for members awaiting confirmation: the owner's own entry never had
    // one ("Could not find your public key"), and the fallback took the first member with
    // ANY key — which would have wrapped the new collection to somebody else entirely.
    const publicKey = myPublicKey
    if (!publicKey) {
      toast.error('Could not find your public key. Try reloading.')
      return
    }

    setBusy('new')
    const { raw, key } = await createCollectionKey()
    try {
      const name = await encryptText(label, key)
      const encryptedKey = await wrapCollectionKeyFor(raw, { publicKey, pqPublicKey: myPqPublicKey })
      await collectionsApi.create(name, encryptedKey)
      setNewCollection('')
      toast.success('Collection created')
      refresh()
    } catch (error) {
      fail(error)
    } finally {
      wipe(raw)
      setBusy(null)
    }
  }

  /**
   * Rotate a collection key and re-encrypt everything in it.
   *
   * This is what makes removing somebody mean something. It is deliberately offered as
   * an explicit action rather than run automatically on removal: it rewrites every item
   * in the collection, and doing that silently in the background — where a half-finished
   * run would leave items on the old key — is not a trade worth making.
   */
  const rekey = async (collection: SharedCollection) => {
    if (!vaultKey) return
    setBusy(collection.id)
    try {
      const members = (family.data?.family?.members ?? [])
        .filter((member) => member.status === 'active' && member.userId && member.publicKey)
        .map((member) => ({ userId: member.userId, publicKey: member.publicKey, pqPublicKey: member.pqPublicKey ?? null }))

      const { key, keys, skipped } = await rotateKeyFor(members)

      // Every item, or the server refuses — see collectionsApi.rekey.
      const items = ciphers.filter((cipher) => cipher.collectionId === collection.id)
      const reEncrypted = []
      for (const item of items) {
        // eslint-disable-next-line no-await-in-loop
        reEncrypted.push({ id: item.id, data: await encryptItem(item.data, key, { type: item.type, collectionId: collection.id, previous: item.seal }) })
      }
      const name = await encryptText(
        useVaultStore.getState().collections.find((c) => c.id === collection.id)?.name ?? 'Shared',
        key,
      )

      await collectionsApi.rekey(collection.id, { name, keys, ciphers: reEncrypted })
      toast.success('Collection re-keyed', {
        description: skipped.length
          ? `${reEncrypted.length} items re-encrypted. ${skipped.length} member(s) skipped — they will need confirming again.`
          : `${reEncrypted.length} item${reEncrypted.length === 1 ? '' : 's'} re-encrypted. Anyone removed can no longer read new changes.`,
      })
      refresh()
    } catch (error) {
      fail(error)
    } finally {
      setBusy(null)
    }
  }

  const removeMember = useMutation({
    mutationFn: (member: FamilyMember) => familyApi.removeMember(member.id),
    onSuccess: (result) => {
      if (result.hadAccess && result.collectionsNeedingRekey.length > 0) {
        toast.warning('Removed — but they have seen the keys', {
          description:
            'They can no longer load new changes. To make sure they cannot read what they '
            + 'already have, re-key the affected collections below.',
          duration: 14000,
        })
      } else {
        toast.success('Member removed')
      }
      setRemoving(null)
      refresh()
    },
    onError: fail,
  })

  const data = family.data
  const members = data?.family?.members ?? []
  const isOwner = data?.family?.isOwner ?? false
  // Teams (2026-12-28): `collections` now also returns team folders; they are managed on the Team page.
  const shared = (collections.data?.collections ?? []).filter((c) => c.kind !== 'team')

  if (family.isLoading) return <Skeleton className="h-64" />

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Family"
          description="Up to six accounts that can share collections of items. Your own vault stays private — only what you put in a collection is shared."
          action={
            data?.family && isOwner ? (
              <Button size="sm" icon={<UserPlus className="size-4" />} onClick={() => setInviteOpen(true)}>
                Invite
              </Button>
            ) : undefined
          }
        />
        <CardBody className="pt-4">
          <UpgradeGate feature={FEATURE.SHARING}>
            {!data?.family && (
              <div className="text-center">
                <Users className="mx-auto mb-3 size-8 text-subtle" aria-hidden />
                <p className="text-secondary mb-4 text-muted">
                  You have not set up a family yet.
                </p>
                <Button loading={start.isPending} onClick={() => start.mutate()}>
                  Create a family
                </Button>
              </div>
            )}

            <div className="space-y-3">
              {members.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-raised p-3.5"
                >
                  <div className="min-w-0">
                    <p className="text-secondary text-fg">{member.email}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <Badge tone={STATUS[member.status]?.tone ?? 'neutral'}>
                        {STATUS[member.status]?.label ?? member.status}
                      </Badge>
                      {member.role === 'owner' && <Badge tone="brand">Owner</Badge>}
                    </div>
                  </div>

                  <div className="flex shrink-0 gap-2">
                    {member.status === 'accepted' && member.publicKey && (
                      <Button
                        size="sm"
                        loading={busy === member.id}
                        onClick={() => void confirmMember(member)}
                      >
                        Confirm
                      </Button>
                    )}
                    {isOwner && member.role !== 'owner' && (
                      <Button size="sm" variant="ghost" onClick={() => setRemoving(member)}>
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {members.some((member) => member.status === 'accepted') && (
              <p className="text-caption mt-3 text-warning">
                Someone is waiting to be confirmed. Until you do, they are in the family and
                can see nothing — confirming is what encrypts the collection keys to them.
              </p>
            )}
          </UpgradeGate>
        </CardBody>
      </Card>

      {data?.family && (
        <Card>
          <CardHeader
            title="Shared collections"
            description="Items in a collection are encrypted with that collection's own key — not yours."
          />
          <CardBody className="space-y-4 pt-4">
            {collections.isLoading && <Skeleton className="h-16" />}

            <div className="space-y-3">
              {shared.map((collection) => {
                const decrypted = useVaultStore
                  .getState()
                  .collections.find((c) => c.id === collection.id)
                const count = ciphers.filter((c) => c.collectionId === collection.id).length
                return (
                  <div
                    key={collection.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-raised p-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-secondary flex items-center gap-2 text-fg">
                        <FolderLock className="size-4 shrink-0 text-subtle" aria-hidden />
                        {decrypted?.name ?? 'Unavailable'}
                      </p>
                      <p className="text-caption mt-1 text-subtle">
                        {count} item{count === 1 ? '' : 's'} · {collection.memberCount} member
                        {collection.memberCount === 1 ? '' : 's'} · key v{collection.keyVersion}
                      </p>
                    </div>
                    <IconButton
                      label="Re-key this collection"
                      onClick={() => void rekey(collection)}
                      disabled={busy === collection.id}
                    >
                      <KeyRound className="size-4" />
                    </IconButton>
                  </div>
                )
              })}
            </div>

            <Separator />

            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <Field label="New collection" htmlFor="collection-name">
                  <Input
                    id="collection-name"
                    value={newCollection}
                    onChange={(event) => setNewCollection(event.target.value)}
                    placeholder="Household"
                  />
                </Field>
              </div>
              <Button
                icon={<Plus className="size-4" />}
                loading={busy === 'new'}
                onClick={() => void createCollection()}
              >
                Create
              </Button>
            </div>
            <p className="text-caption text-subtle">
              The name is encrypted too — we cannot read it any more than the items inside.
            </p>
          </CardBody>
        </Card>
      )}

      <Dialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        title="Invite someone to your family"
        description="They will need a LisaVault account of their own. Their vault stays private; only shared collections are visible to you both."
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            invite.mutate()
          }}
        >
          <Field label="Their email" htmlFor="family-invite-email">
            <Input
              id="family-invite-email"
              type="email"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
              required
              autoFocus
            />
          </Field>
          <Button type="submit" fullWidth loading={invite.isPending}>
            Send invitation
          </Button>
        </form>
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${removing?.email}?`}
        description={
          removing?.status === 'active'
            ? 'They stop seeing shared collections immediately. But they have already seen '
              + 'the collection keys, so anything they synced stays readable to them. Re-key '
              + 'each collection afterwards to cut that off — the option is on every collection below.'
            : 'They will be removed from the family. They never had access to anything shared.'
        }
        confirmLabel="Remove"
        destructive
        loading={removeMember.isPending}
        onConfirm={() => removing && removeMember.mutate(removing)}
      />
    </div>
  )
}
