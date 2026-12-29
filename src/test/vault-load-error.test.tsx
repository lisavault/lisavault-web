// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

import VaultPage from '@/pages/app/VaultPage'
import { TooltipProvider } from '@/components/ui/overlay'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'

/** Audit 2026-12-28: a failed first load must not say "Your vault is empty — import". */
const session0 = useSessionStore.getState()
const vault0 = useVaultStore.getState()
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useSessionStore.setState(session0, true)
  useVaultStore.setState(vault0, true)
})

const renderVault = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <TooltipProvider><MemoryRouter><VaultPage /></MemoryRouter></TooltipProvider>
  </QueryClientProvider>,
)

describe('vault page when the first load fails', () => {
  it('shows "Couldn’t load your vault" with Try again — never the empty-vault import prompt', async () => {
    useSessionStore.setState({ status: 'unlocked', profile: { id: 'u1', email: 'a@b.example' } as never })
    const sync = vi.fn(async () => {})
    useVaultStore.setState({ ciphers: [], folders: [], collections: [], loading: false, syncedAt: null, error: 'Could not reach the server.', sync: sync as never })
    renderVault()
    expect(await screen.findByText('Couldn’t load your vault')).toBeTruthy()
    expect(screen.queryByText('Your vault is empty')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(sync).toHaveBeenCalledWith(true)
  })

  it('a genuinely empty vault (loaded fine) still offers the import', async () => {
    useSessionStore.setState({ status: 'unlocked', profile: { id: 'u1', email: 'a@b.example' } as never })
    useVaultStore.setState({ ciphers: [], folders: [], collections: [], loading: false, syncedAt: 'now', error: null, sync: vi.fn(async () => {}) as never })
    renderVault()
    expect(await screen.findByText('Your vault is empty')).toBeTruthy()
  })
})

describe('empty the trash (audit 2026-12-28)', () => {
  it('🔴 the dialog states ALL personal trash — not what the search shows — and says shared items stay', async () => {
    useSessionStore.setState({ status: 'unlocked', profile: { id: 'u1', email: 'a@b.example' } as never })
    const trashed = (id: string, name: string, collectionId: string | null = null) => ({
      id, type: 1, folderId: null, collectionId, favorite: false, deletedAt: '2026-12-01', createdAt: '', revisionDate: '',
      data: { name, notes: '', fields: [], login: { username: '', password: '', uris: [] } },
    })
    useVaultStore.setState({
      ciphers: [trashed('a', 'Alpha'), trashed('b', 'Beta'), trashed('c', 'Gamma'), trashed('s', 'Shared wifi', 'col1')] as never,
      folders: [], collections: [], loading: false, syncedAt: 'now', error: null, sync: vi.fn(async () => {}) as never,
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider><MemoryRouter initialEntries={['/vault?filter=trash']}><VaultPage /></MemoryRouter></TooltipProvider>
      </QueryClientProvider>,
    )
    await userEvent.type(screen.getByPlaceholderText(/Search/i), 'Alpha')
    await userEvent.click(screen.getByRole('button', { name: /^Empty$/ }))
    expect(await screen.findByText(/^3 items in your trash will be deleted permanently \(1 shared item stay/)).toBeTruthy()
  })
})
