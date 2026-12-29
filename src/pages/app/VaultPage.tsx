import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useDrawer } from '@/hooks/use-drawer'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AlertTriangle, Download, KeyRound, ListFilter, Plus, RefreshCw, Search, ShieldCheck, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'

import { ItemDetail } from '@/components/vault/ItemDetail'
import { ItemEditor } from '@/components/vault/ItemEditor'
import { ItemList } from '@/components/vault/ItemList'
import { VaultFilters, inVault } from '@/components/vault/VaultFilters'
import { Button, IconButton } from '@/components/ui/button'
import { Select } from '@/components/ui/controls'
import { Input } from '@/components/ui/field'
import { ConfirmDialog } from '@/components/ui/overlay'
import { EmptyState, Skeleton } from '@/components/ui/surface'
import { GetStarted } from '@/components/vault/GetStarted'
import { cn } from '@/lib/utils'
import { CipherType, cipherSubtitle, primaryHost } from '@/types/vault'
import { useVaultStore } from '@/stores/vault'

/**
 * The vault: filters, the filtered list, and the selected item.
 *
 * Three columns on wide screens (filters | list | item). Below `xl` there is no room for
 * a third column beside the item, so the filters move into a drawer behind a "Filters"
 * button; on mobile the list and the item take turns. Filters and the selected item both
 * live in the URL, so any view is a shareable link and the back button behaves the way
 * people expect.
 *
 * Search runs client-side over decrypted items. Nothing typed here reaches a server,
 * which is a real privacy difference: a server-side search would reveal which accounts
 * someone looks up and when.
 */

type Mode = { kind: 'view' } | { kind: 'edit' } | { kind: 'new'; type: CipherType }

const SORT_OPTIONS = [
  { value: 'name', label: 'Name (A–Z)' },
  { value: 'recent', label: 'Recently updated' },
  { value: 'created', label: 'Newest first' },
]

/** One collator for every sort — creating one per comparison is the slow part of localeCompare. */
const NAME_COLLATOR = new Intl.Collator('en', { sensitivity: 'base' })

export default function VaultPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const ciphers = useVaultStore((s) => s.ciphers)
  const folders = useVaultStore((s) => s.folders)
  const collections = useVaultStore((s) => s.collections)
  const loading = useVaultStore((s) => s.loading)
  // Audit 2026-12-28: a failed first load used to fall through to "Your vault is empty —
  // import", inviting a second import of everything once the network came back.
  const syncError = useVaultStore((s) => s.error)
  const syncedAt = useVaultStore((s) => s.syncedAt)
  const syncVault = useVaultStore((s) => s.sync)
  // Emptying the trash removes ALL your personal trashed items — whatever the search box
  // shows — and never shared ones (the server keeps those for the folder's other members).
  // The count must say exactly that, for an action nobody can undo (audit 2026-12-28).
  const personalTrashCount = ciphers.filter((c) => c.deletedAt && !c.collectionId).length
  const sharedTrashCount = ciphers.filter((c) => c.deletedAt && c.collectionId).length
  const emptyTrash = useVaultStore((s) => s.emptyTrash)

  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('name')
  const [mode, setMode] = useState<Mode>({ kind: 'view' })
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filtersRef = useRef<HTMLElement>(null)
  // Escape anywhere, Tab kept inside, focus back to the Filters button on close (audit 2026-12-28).
  useDrawer(filtersOpen, () => setFiltersOpen(false), filtersRef)

  const typeFilter = searchParams.get('type')
  const folderFilter = searchParams.get('folder')
  const collectionFilter = searchParams.get('collection')
  const namedFilter = searchParams.get('filter')
  const selectedId = searchParams.get('item')

  const inTrash = namedFilter === 'trash'

  const setSelected = (id: string | null) => {
    const next = new URLSearchParams(searchParams)
    if (id) next.set('item', id)
    else next.delete('item')
    setSearchParams(next, { replace: true })
  }

  /**
   * Large vaults (audit 2026-12-28): each keystroke used to rebuild a lower-cased text for
   * every item and re-sort with localeCompare. Now the search text is built once per sync
   * (keyed on `ciphers`), typing goes through useDeferredValue so the box never stalls, and
   * one Intl.Collator is reused for sorting.
   */
  const searchText = useMemo(() => {
    const map = new Map<string, string>()
    for (const cipher of ciphers) {
      map.set(cipher.id, [
        cipher.data.name,
        cipherSubtitle(cipher),
        primaryHost(cipher) ?? '',
        cipher.data.notes,
        ...cipher.data.login?.uris.map((u) => u.uri) ?? [],
      ].join(' ').toLowerCase())
    }
    return map
  }, [ciphers])
  const deferredQuery = useDeferredValue(query)

  const visible = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase()

    let list = ciphers.filter((cipher) => (inTrash ? !!cipher.deletedAt : !cipher.deletedAt))

    if (typeFilter) list = list.filter((c) => c.type === Number(typeFilter))
    if (folderFilter) {
      list = folderFilter === 'none'
        ? list.filter((c) => !c.folderId)
        : list.filter((c) => c.folderId === folderFilter)
    }
    // Which vault — independent of the item filter, so "Logins in the Family vault" is one view.
    if (collectionFilter) list = list.filter((c) => inVault(c, collectionFilter))
    if (namedFilter === 'favorites') list = list.filter((c) => c.favorite)

    if (term) {
      list = list.filter((cipher) => (searchText.get(cipher.id) ?? '').includes(term))
    }

    const sorted = [...list]
    if (sort === 'name') {
      sorted.sort((a, b) => NAME_COLLATOR.compare(a.data.name || '', b.data.name || ''))
    } else if (sort === 'recent') {
      sorted.sort((a, b) => +new Date(b.revisionDate) - +new Date(a.revisionDate))
    } else {
      sorted.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    }

    // Favourites float to the top of an unfiltered, name-sorted list.
    if (sort === 'name' && !namedFilter) {
      sorted.sort((a, b) => Number(b.favorite) - Number(a.favorite))
    }
    return sorted
  }, [ciphers, searchText, deferredQuery, sort, typeFilter, folderFilter, collectionFilter, namedFilter, inTrash])

  const selected = useMemo(
    () => ciphers.find((c) => c.id === selectedId) ?? null,
    [ciphers, selectedId],
  )

  // A selected item that disappears (deleted, filtered away) shouldn't leave a stale pane.
  useEffect(() => {
    if (selectedId && !selected) setSelected(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, selected])

  const itemHeading = inTrash
    ? 'Trash'
    : namedFilter === 'favorites'
      ? 'Favourites'
      : folderFilter === 'none'
        ? 'No folder'
        : folderFilter
        ? folders.find((f) => f.id === folderFilter)?.name ?? 'Folder'
        : typeFilter
          ? { [CipherType.Login]: 'Logins', [CipherType.Card]: 'Cards', [CipherType.Identity]: 'Identities', [CipherType.Note]: 'Secure notes' }[
              Number(typeFilter) as CipherType
            ]
          : 'All items'

  const vaultName = !collectionFilter
    ? null
    : collectionFilter === 'personal'
      ? 'My vault'
      : collectionFilter === 'shared'
        ? 'Shared'
        : collections.find((c) => c.id === collectionFilter)?.name ?? 'Shared vault'

  // "All items" in one vault is just that vault; anything narrower says where it is looking.
  const heading = !vaultName ? itemHeading : itemHeading === 'All items' ? vaultName : `${itemHeading} · ${vaultName}`

  // A new item lands where the user is looking: the open folder, and the open shared vault
  // (only a real, readable collection — "My vault" and "all" both mean personal).
  const newItemCollection =
    collectionFilter && collections.some((c) => c.id === collectionFilter && c.readable && c.canEdit) ? collectionFilter : null
  const newItemFolder = folderFilter && folderFilter !== 'none' ? folderFilter : null

  const clearFilters = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('type')
    next.delete('folder')
    next.delete('filter')
    next.delete('collection')
    setSearchParams(next)
  }

  // Leaving an editor with unsaved changes asks first (audit 2026-12-28).
  const [editorDirty, setEditorDirty] = useState(false)
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null)
  const guarded = (action: () => void) => {
    if (mode.kind !== 'view' && editorDirty) setPendingLeave(() => action)
    else action()
  }

  const startNew = (type: CipherType = CipherType.Login) => guarded(() => {
    setSelected(null)
    setMode({ kind: 'new', type })
  })

  const detailOpen = mode.kind === 'new' || !!selected

  const hasFilter = !!(typeFilter || folderFilter || namedFilter || collectionFilter)

  return (
    <div className="flex h-[calc(100dvh-4rem)]">
      {/* ── filter pane (inline from xl) ───────────────────────── */}
      <aside aria-label="Vault filters" className="hidden w-60 shrink-0 overflow-y-auto border-r border-border xl:block">
        <VaultFilters />
      </aside>

      {/* ── filter drawer (below xl) ───────────────────────────── */}
      {filtersOpen && (
        <div className="fixed inset-0 z-50 xl:hidden">
          <button
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setFiltersOpen(false)}
            aria-label="Close filters"
          />
          <aside
            ref={filtersRef}
            role="dialog"
            aria-modal="true"
            aria-label="Vault filters"
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-border bg-surface"
          >
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-border px-5">
              <span className="text-sm font-semibold text-fg">Filters</span>
              <IconButton label="Close filters" onClick={() => setFiltersOpen(false)} autoFocus>
                <X className="size-4" />
              </IconButton>
            </div>
            <div className="flex-1 overflow-y-auto">
              <VaultFilters onPick={() => setFiltersOpen(false)} />
            </div>
          </aside>
        </div>
      )}

      {/* ── list pane ─────────────────────────────────────────── */}
      <div
        className={cn(
          'flex min-w-0 flex-col border-r border-border',
          'w-full lg:w-[26rem] lg:shrink-0 xl:w-[24rem] 2xl:w-[27rem]',
          detailOpen && 'hidden lg:flex',
        )}
      >
        <div className="space-y-3 border-b border-border p-4">
          <div className="flex items-center gap-2">
            <div className="xl:hidden">
              <IconButton label="Filters" onClick={() => setFiltersOpen(true)} className="size-8">
                <ListFilter className={cn('size-4', hasFilter && 'text-brand')} />
              </IconButton>
            </div>
            <h1 className="flex-1 truncate text-lead font-semibold text-fg">{heading}</h1>
            <span className="text-secondary tabular-nums text-subtle">{visible.length}</span>
            {hasFilter && (
              <IconButton label="Clear filter" onClick={clearFilters} className="size-7">
                <X className="size-3.5" />
              </IconButton>
            )}
          </div>

          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search this list…"
            icon={<Search className="size-4" />}
            className="h-10"
            aria-label="Search items"
          />

          <div className="flex items-center gap-2">
            <Select
              label="Sort"
              value={sort}
              onValueChange={setSort}
              options={SORT_OPTIONS}
              className="h-9 flex-1 text-secondary"
            />
            {inTrash ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setConfirmEmptyTrash(true)}
                disabled={!personalTrashCount}
                icon={<Trash2 className="size-3.5" />}
              >
                Empty
              </Button>
            ) : (
              <Button size="sm" onClick={() => startNew()} icon={<Plus className="size-4" />}>
                New
              </Button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Phones/tablets have no empty detail pane, so the checklist rides here as a
              one-line bar that expands on tap. */}
          <div className="lg:hidden">
            <GetStarted variant="compact" onAddItem={() => startNew()} />
          </div>
          {loading && !ciphers.length ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="flex items-center gap-3">
                  <Skeleton className="size-9 rounded-lg" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-2/5" />
                    <Skeleton className="h-3 w-3/5" />
                  </div>
                </div>
              ))}
            </div>
          ) : syncError && !syncedAt ? (
            <div role="alert">
              <EmptyState
                icon={<AlertTriangle className="size-5" />}
                title="Couldn’t load your vault"
                description="Your items are safe — this device just couldn’t reach LisaVault. Check your connection and try again."
                action={
                  <Button size="sm" onClick={() => void syncVault(true).catch(() => {})} loading={loading} icon={<RefreshCw className="size-4" />}>
                    Try again
                  </Button>
                }
              />
            </div>
          ) : visible.length === 0 ? (
            query ? (
              <EmptyState
                icon={<Search className="size-5" />}
                title="Nothing matched"
                description={`No items match “${query}”.`}
                action={
                  <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
                    Clear search
                  </Button>
                }
              />
            ) : inTrash ? (
              <EmptyState
                icon={<Trash2 className="size-5" />}
                title="Trash is empty"
                description="Deleted items rest here for 30 days before being removed for good."
              />
            ) : ciphers.length === 0 ? (
              <EmptyState
                icon={<KeyRound className="size-5" />}
                title="Your vault is empty"
                description="Most people already have passwords saved in Google or Chrome. Bring them all over in one go — they are encrypted here before they are uploaded."
                action={
                  // Import leads: an empty vault is the moment people decide whether to stay,
                  // and typing passwords in one by one is where they give up.
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => navigate('/vault/settings/import')}
                      icon={<Download className="size-4" />}
                    >
                      Import from Google or Chrome
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => startNew()} icon={<Plus className="size-4" />}>
                      Add an item
                    </Button>
                  </div>
                }
              />
            ) : (
              <EmptyState
                icon={<ShieldCheck className="size-5" />}
                title="Nothing here yet"
                description="No items match this filter."
                action={
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Show all items
                  </Button>
                }
              />
            )
          ) : (
            <ItemList
              ciphers={visible}
              selectedId={selectedId}
              onSelect={(cipher) => guarded(() => {
                setSelected(cipher.id)
                setMode({ kind: 'view' })
              })}
            />
          )}
        </div>
      </div>

      {/* ── detail pane ───────────────────────────────────────── */}
      <div className={cn('min-w-0 flex-1', !detailOpen && 'hidden lg:block')}>
        {mode.kind === 'new' ? (
          <ItemEditor
            initialType={mode.type}
            folderId={newItemFolder}
            collectionId={newItemCollection}
            onDone={(cipher) => {
              setMode({ kind: 'view' })
              setSelected(cipher.id)
            }}
            onCancel={() => setMode({ kind: 'view' })}
            onDirtyChange={setEditorDirty}
          />
        ) : selected ? (
          mode.kind === 'edit' ? (
            <ItemEditor
              cipher={selected}
              onDone={() => setMode({ kind: 'view' })}
              onCancel={() => setMode({ kind: 'view' })}
              onDirtyChange={setEditorDirty}
            />
          ) : (
            <ItemDetail
              cipher={selected}
              onEdit={() => setMode({ kind: 'edit' })}
              onClose={() => setSelected(null)}
            />
          )
        ) : (
          // Nothing selected: the onboarding checklist lives here until it is done or hidden —
          // this pane used to hold only "Select an item".
          <div className="hidden h-full overflow-y-auto lg:block">
            <GetStarted
              variant="panel"
              onAddItem={() => startNew()}
              fallback={
                <div className="flex h-full items-center justify-center">
                  <EmptyState
                    icon={<KeyRound className="size-5" />}
                    title="Select an item"
                    description="Pick something from the list, or press ⌘K to search your whole vault."
                  />
                </div>
              }
            />
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingLeave !== null}
        onOpenChange={(open) => { if (!open) setPendingLeave(null) }}
        title="Discard your changes?"
        description="What you typed in the item you are editing has not been saved."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => { const go = pendingLeave; setPendingLeave(null); setEditorDirty(false); go?.() }}
      />

      <ConfirmDialog
        open={confirmEmptyTrash}
        onOpenChange={setConfirmEmptyTrash}
        title="Empty the trash?"
        description={`${personalTrashCount} item${personalTrashCount === 1 ? '' : 's'} in your trash will be deleted permanently${sharedTrashCount ? ` (${sharedTrashCount} shared item${sharedTrashCount === 1 ? '' : 's'} stay, for the others in that folder)` : ''}. We hold no readable copy, so this cannot be undone by anyone.`}
        confirmLabel="Delete permanently"
        destructive
        onConfirm={async () => {
          try {
            const purged = await emptyTrash()
            toast.success(`Deleted ${purged} item${purged === 1 ? '' : 's'}`)
          } catch (error) {
            toast.error('Could not empty the trash', { description: (error as Error).message })
          }
          setConfirmEmptyTrash(false)
        }}
      />
    </div>
  )
}
