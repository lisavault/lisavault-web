// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { collectionsApi, vaultApi } from '@/lib/api/endpoints'
import { encryptJson, importAesKey, randomBytes } from '@/lib/crypto'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'

/**
 * Audit 2026-12-28: a sync still running when the vault locked wrote decrypted items back
 * into memory behind the lock screen; a slow sync could also overwrite a just-saved edit.
 */
const session0 = useSessionStore.getState()
const vault0 = useVaultStore.getState()
afterEach(() => {
  vi.restoreAllMocks()
  useSessionStore.setState(session0, true)
  useVaultStore.setState(vault0, true)
})

describe('a sync that finishes after the vault locked', () => {
  it('🔴 does NOT put decrypted items back in memory', async () => {
    const key = await importAesKey(randomBytes(32))
    useSessionStore.setState({ status: 'unlocked', vaultKey: key, profile: { id: 'u1', email: 'a@b.example' } as never })
    vi.spyOn(collectionsApi, 'list').mockResolvedValue({ collections: [] })
    let answer!: (v: unknown) => void
    vi.spyOn(vaultApi, 'sync').mockReturnValue(new Promise((resolve) => { answer = resolve }) as never)
    vi.spyOn(vaultApi, 'emptyTrash').mockResolvedValue(undefined as never)

    const running = useVaultStore.getState().sync()
    await vi.waitFor(() => expect(vaultApi.sync).toHaveBeenCalled())

    // The vault locks while the server is still answering.
    useSessionStore.setState({ status: 'locked', vaultKey: null })
    useVaultStore.getState().clear()

    answer({
      ciphers: [{ id: 'c1', type: 1, data: await encryptJson({ name: 'Bank', password: 'secret' }, key), folderId: null, collectionId: null, favorite: false, deletedAt: null, revisionDate: '', createdAt: '' }],
      folders: [], syncedAt: 'now', profile: {},
    })
    await running
    expect(useVaultStore.getState().ciphers).toEqual([])
  })
})
