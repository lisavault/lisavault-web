// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'

import { ImportExportSettings } from '@/pages/app/settings/ImportExportSettings'
import { vaultApi } from '@/lib/api/endpoints'
import { importAesKey, randomBytes } from '@/lib/crypto'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'

/**
 * Audit 2026-12-28. Imports go in batches of 100. Two bugs:
 *   - folders were sent only with batch 1, and the server only knows folder NAMES within
 *     the request that made them — so items 101+ lost their folders;
 *   - a failed batch left batches 1..n-1 saved with no word about it, and pressing Import
 *     again uploaded everything again (duplicates).
 */

const session0 = useSessionStore.getState()
const vault0 = useVaultStore.getState()
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useSessionStore.setState(session0, true)
  useVaultStore.setState(vault0, true)
})

const bitwardenExport = (count: number) => JSON.stringify({
  folders: [{ id: 'bw-f1', name: 'Clients' }],
  items: Array.from({ length: count }, (_, i) => ({
    type: 1, name: `Site ${i + 1}`, folderId: 'bw-f1', login: { username: `u${i}`, password: `p${i}`, uris: [] },
  })),
})

describe('import in batches', () => {
  it('🔴 later batches keep their folder; a failure says how far it got; Import again resumes without duplicates', async () => {
    useSessionStore.setState({ vaultKey: await importAesKey(randomBytes(32)), profile: { id: 'u1', email: 'a@b.example' } as never })
    const sync = vi.fn(async () => {})
    useVaultStore.setState({ sync: sync as never, ciphers: [], folders: [] })

    let call = 0
    const bulk = vi.spyOn(vaultApi, 'bulkCreate').mockImplementation(async (payload) => {
      call += 1
      if (call === 2) throw new Error('Network dropped.')
      const folderMap: Record<string, string> = payload.folders ? { Clients: 'srv-folder-1' } : {}
      return { imported: payload.ciphers.length, folderMap, ciphers: [] }
    })

    render(
      <QueryClientProvider client={new QueryClient()}>
        <Toaster />
        <ImportExportSettings />
      </QueryClientProvider>,
    )
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File([bitwardenExport(250)], 'export.json', { type: 'application/json' })] } })
    await userEvent.click(await screen.findByRole('button', { name: /Import now/ }))

    expect(await screen.findByText(/Imported 100 of 250/)).toBeTruthy()
    expect(sync).toHaveBeenCalled() // shows what DID arrive

    const first = bulk.mock.calls[0][0]
    const second = bulk.mock.calls[1][0]
    expect(first.folders).toHaveLength(1)
    expect(first.ciphers).toHaveLength(100)
    expect(second.folders).toBeUndefined()
    // Batch 2 points at the folder batch 1 created, by id — not by a name the server forgot.
    expect(second.ciphers.every((c) => c.folderId === 'srv-folder-1' && !c.folderRef)).toBe(true)

    // Press Import again: picks up at item 101, creates no folders again.
    await userEvent.click(screen.getByRole('button', { name: /Import now/ }))
    await waitFor(() => expect(bulk).toHaveBeenCalledTimes(4))
    const resumed = bulk.mock.calls.slice(2).map((c) => c[0])
    expect(resumed.every((p) => p.folders === undefined)).toBe(true)
    expect(resumed.reduce((n, p) => n + p.ciphers.length, 0)).toBe(150)
    expect(await screen.findByText(/Imported 250 items/)).toBeTruthy()
    // 🔴 The re-sent batch carries the SAME references as the attempt that failed, so if that
    // attempt actually reached the server, the server skips the items instead of duplicating.
    const failedRefs = second.ciphers.map((c) => c.clientRef)
    expect(failedRefs.every((r) => typeof r === 'string' && r.length >= 16)).toBe(true)
    expect(resumed[0].ciphers.map((c) => c.clientRef)).toEqual(failedRefs)
    // And every item in the whole import has its own reference.
    const all = [first, ...resumed].flatMap((p) => p.ciphers.map((c) => c.clientRef))
    expect(new Set(all).size).toBe(250)
  })
})
