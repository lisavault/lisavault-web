import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ChevronDown,
  CreditCard,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  Globe,
  LayoutGrid,
  Layers,
  Pencil,
  Star,
  StickyNote,
  Trash2,
  UserRound,
  CircleUser,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'

import { NavCount, NavGroup, navIconClass, navItemClass } from '@/components/app/nav'
import { Button, IconButton } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { Dialog } from '@/components/ui/overlay'
import { cn } from '@/lib/utils'
import { CipherType, type DecryptedCipher } from '@/types/vault'
import { useVaultStore } from '@/stores/vault'

/**
 * The vault's filters — which vault, which kind of item, which folder — in the vault page
 * itself rather than the app sidebar (the Bitwarden layout), so the sidebar only holds
 * places and this panel only holds ways of narrowing the list.
 *
 * Everything lives in the URL as query params, so a filtered view is linkable, survives a
 * reload, and the back button behaves. Two independent dimensions:
 *
 *   - `collection` — WHICH VAULT: absent = all, `personal` = My vault, `<id>` = one shared
 *     collection (`shared` = any collection, kept for old links). It persists while the
 *     item filter changes, so "Logins in the Family vault" is one view.
 *   - `type` / `folder` / `filter` — WHAT: mutually exclusive, picking one clears the rest.
 *
 * Counts are scoped to the selected vault, so a number beside "Logins" is always the
 * number of rows that click will show.
 */

/** Which vault an item belongs to, as the `collection` param names it. */
export function inVault(cipher: DecryptedCipher, vault: string | null): boolean {
  if (!vault) return true
  if (vault === 'personal') return !cipher.collectionId
  if (vault === 'shared') return !!cipher.collectionId
  return cipher.collectionId === vault
}

type WhatParam = 'type' | 'folder' | 'filter'

export function VaultFilters({ onPick }: { onPick?: () => void }) {
  const ciphers = useVaultStore((s) => s.ciphers)
  const folders = useVaultStore((s) => s.folders)
  const collections = useVaultStore((s) => s.collections)
  const createFolder = useVaultStore((s) => s.createFolder)
  const renameFolder = useVaultStore((s) => s.renameFolder)
  const deleteFolder = useVaultStore((s) => s.deleteFolder)

  const [searchParams, setSearchParams] = useSearchParams()
  const vault = searchParams.get('collection')

  const [foldersExpanded, setFoldersExpanded] = useState(true)
  const [folderDialog, setFolderDialog] = useState<{ id?: string; name: string } | null>(null)
  const [savingFolder, setSavingFolder] = useState(false)

  const counts = useMemo(() => {
    const scoped = ciphers.filter((c) => inVault(c, vault))
    const active = scoped.filter((c) => !c.deletedAt)
    const live = ciphers.filter((c) => !c.deletedAt)
    return {
      allVaults: live.length,
      personal: live.filter((c) => !c.collectionId).length,
      byCollection: collections.reduce<Record<string, number>>((acc, collection) => {
        acc[collection.id] = live.filter((c) => c.collectionId === collection.id).length
        return acc
      }, {}),
      all: active.length,
      favorites: active.filter((c) => c.favorite).length,
      logins: active.filter((c) => c.type === CipherType.Login).length,
      cards: active.filter((c) => c.type === CipherType.Card).length,
      identities: active.filter((c) => c.type === CipherType.Identity).length,
      notes: active.filter((c) => c.type === CipherType.Note).length,
      noFolder: active.filter((c) => !c.folderId).length,
      trash: scoped.filter((c) => c.deletedAt).length,
      byFolder: folders.reduce<Record<string, number>>((acc, folder) => {
        acc[folder.id] = active.filter((c) => c.folderId === folder.id).length
        return acc
      }, {}),
    }
  }, [ciphers, folders, collections, vault])

  const what = (['type', 'folder', 'filter'] as const).find((p) => searchParams.has(p))

  const pickVault = (value: string | null) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set('collection', value)
    else next.delete('collection')
    setSearchParams(next)
    onPick?.()
  }

  const pickWhat = (param: WhatParam | null, value?: string) => {
    const next = new URLSearchParams(searchParams)
    next.delete('type')
    next.delete('folder')
    next.delete('filter')
    if (param && value) next.set(param, value)
    setSearchParams(next)
    onPick?.()
  }

  const isWhat = (param: WhatParam, value: string) => searchParams.get(param) === value

  const saveFolder = async () => {
    const name = folderDialog?.name.trim()
    if (!name) return

    setSavingFolder(true)
    try {
      if (folderDialog?.id) await renameFolder(folderDialog.id, name)
      else await createFolder(name)
      setFolderDialog(null)
    } catch (error) {
      toast.error('Could not save the folder', { description: (error as Error).message })
    } finally {
      setSavingFolder(false)
    }
  }

  const removeFolder = async (id: string) => {
    try {
      await deleteFolder(id)
      if (isWhat('folder', id)) pickWhat(null)
      // Deleting a container must never destroy its contents — the server unfiles them.
      toast.success('Folder deleted', {
        description: 'Items that were inside it were kept, just no longer filed.',
      })
    } catch (error) {
      toast.error('Could not delete the folder', { description: (error as Error).message })
    }
  }

  return (
    <>
      <div className="space-y-6 px-3 py-4">
        {/* Only when there is a choice to make. With no shared collection "All vaults" and
            "My vault" are the same list, and two identical counts read as a bug. */}
        {collections.length > 0 && (
        <NavGroup label="Vaults">
          <Row active={!vault} onClick={() => pickVault(null)} icon={<Layers className="size-4" />} count={counts.allVaults}>
            All vaults
          </Row>
          <Row
            active={vault === 'personal'}
            onClick={() => pickVault('personal')}
            icon={<CircleUser className="size-4" />}
            count={counts.personal}
          >
            My vault
          </Row>
          {collections.map((collection) => (
            <Row
              key={collection.id}
              active={vault === collection.id}
              onClick={() => pickVault(collection.id)}
              icon={<Users className="size-4" />}
              count={counts.byCollection[collection.id] ?? 0}
              muted={!collection.readable}
              title={collection.readable ? undefined : 'This collection was re-keyed — sync again to open it.'}
            >
              {collection.name}
            </Row>
          ))}
        </NavGroup>
        )}

        <NavGroup label="Items">
          <Row active={!what} onClick={() => pickWhat(null)} icon={<LayoutGrid className="size-4" />} count={counts.all}>
            All items
          </Row>
          <Row
            active={isWhat('filter', 'favorites')}
            onClick={() => pickWhat('filter', 'favorites')}
            icon={<Star className="size-4" />}
            count={counts.favorites}
          >
            Favourites
          </Row>
          <TypeRow type={CipherType.Login} icon={<Globe className="size-4" />} count={counts.logins} isWhat={isWhat} pickWhat={pickWhat}>
            Logins
          </TypeRow>
          <TypeRow type={CipherType.Card} icon={<CreditCard className="size-4" />} count={counts.cards} isWhat={isWhat} pickWhat={pickWhat}>
            Cards
          </TypeRow>
          <TypeRow type={CipherType.Identity} icon={<UserRound className="size-4" />} count={counts.identities} isWhat={isWhat} pickWhat={pickWhat}>
            Identities
          </TypeRow>
          <TypeRow type={CipherType.Note} icon={<StickyNote className="size-4" />} count={counts.notes} isWhat={isWhat} pickWhat={pickWhat}>
            Secure notes
          </TypeRow>
        </NavGroup>

        <NavGroup>
          <div className="flex items-center justify-between px-3 pb-1">
            <button
              onClick={() => setFoldersExpanded((v) => !v)}
              aria-expanded={foldersExpanded}
              className="inline-flex items-center gap-1 text-caption font-medium tracking-wide text-subtle uppercase hover:text-muted"
            >
              <ChevronDown className={cn('size-3 transition-transform', !foldersExpanded && '-rotate-90')} />
              Folders
            </button>
            <IconButton label="New folder" onClick={() => setFolderDialog({ name: '' })} className="size-6">
              <FolderPlus className="size-3.5" />
            </IconButton>
          </div>

          {foldersExpanded && (
            <>
              {folders.map((folder) => (
                <div key={folder.id} className="group/folder relative">
                  <Row
                    active={isWhat('folder', folder.id)}
                    onClick={() => pickWhat('folder', folder.id)}
                    icon={<FolderIcon className="size-4" />}
                    count={counts.byFolder[folder.id] ?? 0}
                  >
                    {folder.name}
                  </Row>
                  <div className="absolute top-1/2 right-2 flex -translate-y-1/2 gap-0.5 opacity-0 transition-opacity group-hover/folder:opacity-100 focus-within:opacity-100">
                    <IconButton
                      label={`Rename ${folder.name}`}
                      className="size-6"
                      onClick={() => setFolderDialog({ id: folder.id, name: folder.name })}
                    >
                      <Pencil className="size-3" />
                    </IconButton>
                    <IconButton label={`Delete ${folder.name}`} className="size-6" onClick={() => void removeFolder(folder.id)}>
                      <Trash2 className="size-3" />
                    </IconButton>
                  </div>
                </div>
              ))}
              <Row
                active={isWhat('folder', 'none')}
                onClick={() => pickWhat('folder', 'none')}
                icon={<FolderOpen className="size-4" />}
                count={counts.noFolder}
              >
                No folder
              </Row>
              {folders.length === 0 && (
                <p className="px-3 py-1.5 text-caption text-subtle">
                  Folder names are encrypted too — we can't read them.
                </p>
              )}
            </>
          )}
        </NavGroup>

        <NavGroup>
          <Row
            active={isWhat('filter', 'trash')}
            onClick={() => pickWhat('filter', 'trash')}
            icon={<Trash2 className="size-4" />}
            count={counts.trash}
          >
            Trash
          </Row>
        </NavGroup>
      </div>

      <Dialog
        open={!!folderDialog}
        onOpenChange={(next) => !next && setFolderDialog(null)}
        title={folderDialog?.id ? 'Rename folder' : 'New folder'}
        description="Folder names are encrypted along with everything else."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFolderDialog(null)}>
              Cancel
            </Button>
            <Button onClick={saveFolder} loading={savingFolder} disabled={!folderDialog?.name.trim()}>
              Save
            </Button>
          </>
        }
      >
        <Field label="Name" htmlFor="folder-name">
          <Input
            id="folder-name"
            autoFocus
            value={folderDialog?.name ?? ''}
            onChange={(e) => setFolderDialog((prev) => ({ ...prev, name: e.target.value }))}
            onKeyDown={(e) => e.key === 'Enter' && saveFolder()}
            placeholder="Banking, Work, Family…"
            maxLength={60}
          />
        </Field>
      </Dialog>
    </>
  )
}

function Row({
  active,
  onClick,
  icon,
  count,
  muted,
  title,
  children,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  count?: number
  muted?: boolean
  title?: string
  children: React.ReactNode
}) {
  return (
    <button onClick={onClick} aria-pressed={active} title={title} className={cn(navItemClass(active), muted && 'opacity-60')}>
      <span className={navIconClass(active)}>{icon}</span>
      <span className="flex-1 truncate text-left">{children}</span>
      {count !== undefined && count > 0 && <NavCount value={count} />}
    </button>
  )
}

function TypeRow({
  type,
  icon,
  count,
  isWhat,
  pickWhat,
  children,
}: {
  type: CipherType
  icon: React.ReactNode
  count: number
  isWhat: (param: WhatParam, value: string) => boolean
  pickWhat: (param: WhatParam | null, value?: string) => void
  children: React.ReactNode
}) {
  return (
    <Row active={isWhat('type', String(type))} onClick={() => pickWhat('type', String(type))} icon={icon} count={count}>
      {children}
    </Row>
  )
}
