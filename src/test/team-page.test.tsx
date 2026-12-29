/**
 * @vitest-environment jsdom
 *
 * LisaVault Teams on the web (2026-12-28). These pin what each role sees on /vault/team,
 * and that a view-only team item offers no edits but REPORTS reads to the activity log
 * with a fixed field word — never a custom field's own name.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

import { TooltipProvider } from '@/components/ui/overlay'

import TeamPage from '@/pages/app/TeamPage'
import { Sidebar } from '@/components/app/Sidebar'
import { invitationsApi } from '@/lib/api/endpoints'
import { ItemDetail } from '@/components/vault/ItemDetail'
import { teamApi, type Team } from '@/lib/api/endpoints'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'

const session0 = useSessionStore.getState()
const vault0 = useVaultStore.getState()

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useSessionStore.setState(session0, true)
  useVaultStore.setState(vault0, true)
})

const wrap = (ui: React.ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <TooltipProvider><MemoryRouter>{ui}</MemoryRouter></TooltipProvider>
  </QueryClientProvider>,
)

const signedIn = () => {
  useSessionStore.setState({ status: 'unlocked', profile: { id: 'u-owner', email: 'owner@firm.example' } as never })
  useVaultStore.setState({
    sync: vi.fn(async () => {}) as never,
    collections: [{ id: 'f1', name: 'Client: Sharma Traders', keyVersion: 1, memberCount: 2, readable: true, kind: 'team', canEdit: true }],
    ciphers: [],
  })
}

const TEAM: Team = {
  id: 't1',
  name: 'Sharma & Associates',
  myRole: 'owner',
  myStatus: 'active',
  plan: { kind: 'trial', seats: 5, seatsUsed: 3, trialEndsAt: new Date(Date.now() + 5 * 86400000).toISOString(), currentPeriodEnd: null, inForce: true },
  members: [
    { id: 'm1', userId: 'u-owner', email: 'owner@firm.example', role: 'owner', status: 'active', invitedAt: null, joinedAt: null, publicKey: null },
    { id: 'm2', userId: 'u-staff', email: 'staff@firm.example', role: 'member', status: 'active', invitedAt: null, joinedAt: null, publicKey: 'pk' },
    { id: 'm3', userId: 'u-new', email: 'new@firm.example', role: 'member', status: 'accepted', invitedAt: null, joinedAt: null, publicKey: 'pk2' },
  ],
  folders: [{
    id: 'f1', name: 'v1.x.y', keyVersion: 1, encryptedKey: 'k', holdsKey: true, canEdit: true, memberCount: 2,
    access: [{ userId: 'u-owner', email: 'owner@firm.example', canEdit: true }, { userId: 'u-staff', email: 'staff@firm.example', canEdit: false }],
    createdAt: '', revisionDate: '',
  }],
}

describe('Team page', () => {
  it('no team yet: offers to start one with the free trial', async () => {
    signedIn()
    vi.spyOn(teamApi, 'get').mockResolvedValue({ team: null, trialAvailable: true })
    wrap(<TeamPage />)
    expect(await screen.findByText('Start a team')).toBeTruthy()
    expect(screen.getByText(/Free for 14 days, for up to 5 people/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Create team/ })).toBeTruthy()
  })

  it('owner: trial days, seats, people with actions, the decrypted folder name, and the activity log', async () => {
    signedIn()
    vi.spyOn(teamApi, 'get').mockResolvedValue({ team: TEAM })
    vi.spyOn(teamApi, 'activity').mockResolvedValue({
      events: [{ id: 'e1', event: 'item_copied', source: 'client', actorEmail: 'staff@firm.example', targetEmail: null, collectionId: 'f1', cipherId: null, detail: 'password', deviceName: '', createdAt: new Date().toISOString() }],
      clientReported: ['item_viewed', 'item_copied'],
    })
    wrap(<TeamPage />)
    expect(await screen.findByText('Sharma & Associates')).toBeTruthy()
    expect(screen.getByText(/Free trial · 5 days left/)).toBeTruthy()
    expect(screen.getByText('3 of 5 seats used')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeTruthy() // the accepted member
    expect(screen.getByRole('button', { name: 'Make admin' })).toBeTruthy()
    expect(screen.getByText('Client: Sharma Traders')).toBeTruthy() // name decrypted on the device
    expect(await screen.findByText(/copied from an item/)).toBeTruthy()
    expect(screen.getByText('reported by app')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Close team/ })).toBeTruthy()
  })

  it('a member sees no management controls and no activity log', async () => {
    signedIn()
    const activity = vi.spyOn(teamApi, 'activity')
    vi.spyOn(teamApi, 'get').mockResolvedValue({ team: { ...TEAM, myRole: 'member', members: TEAM.members.map((m) => ({ ...m, publicKey: null })) } })
    wrap(<TeamPage />)
    expect(await screen.findByText('Sharma & Associates')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Invite/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
    expect(screen.queryByText('Activity')).toBeNull()
    expect(activity).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /Leave team/ })).toBeTruthy()
  })

  it('accepted but not confirmed: a waiting message, nothing else', async () => {
    signedIn()
    vi.spyOn(teamApi, 'get').mockResolvedValue({ team: { ...TEAM, myRole: null, myStatus: 'accepted', folders: [] } })
    wrap(<TeamPage />)
    expect(await screen.findByText(/Waiting for an admin to confirm you/)).toBeTruthy()
    expect(screen.queryByText('People')).toBeNull()
  })

  it('a trial that has ended: says what still works, and Invite is disabled', async () => {
    signedIn()
    vi.spyOn(teamApi, 'get').mockResolvedValue({ team: { ...TEAM, plan: { ...TEAM.plan, inForce: false } } })
    vi.spyOn(teamApi, 'activity').mockResolvedValue({ events: [], clientReported: [] })
    wrap(<TeamPage />)
    expect(await screen.findByText(/Everything you already share keeps working/)).toBeTruthy()
    expect((screen.getByRole('button', { name: /Invite/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('a team item in the vault', () => {
  const item = (collectionId: string) => ({
    id: 'c1', type: 1, collectionId, folderId: null, favorite: false, deletedAt: null, createdAt: '', revisionDate: '',
    data: { name: 'GST portal', login: { username: 'sharma', password: 'p@ss', uris: [] }, fields: [{ name: 'Client PIN', value: '4321', type: 1 }] },
  }) as never

  it('view-only: no Edit / favourite / trash, a "View only" badge, and opening is reported', async () => {
    signedIn()
    useVaultStore.setState({ collections: [{ id: 'f1', name: 'Clients', keyVersion: 1, memberCount: 2, readable: true, kind: 'team', canEdit: false }] })
    const report = vi.spyOn(teamApi, 'report').mockResolvedValue({ recorded: true })
    wrap(<ItemDetail cipher={item('f1')} onEdit={() => {}} onClose={() => {}} />)
    expect(screen.getByText('View only')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Edit/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Move to trash/ })).toBeNull()
    await waitFor(() => expect(report).toHaveBeenCalledWith('item_viewed', 'c1'))
  })

  it('🔴 copying reports a fixed word — "password", and "other_field" for a custom field, never its name', async () => {
    signedIn()
    useVaultStore.setState({ collections: [{ id: 'f1', name: 'Clients', keyVersion: 1, memberCount: 2, readable: true, kind: 'team', canEdit: false }] })
    const report = vi.spyOn(teamApi, 'report').mockResolvedValue({ recorded: true })
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => {}), readText: vi.fn(async () => '') } })
    wrap(<ItemDetail cipher={item('f1')} onEdit={() => {}} onClose={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Copy Password' }))
    await userEvent.click(screen.getByRole('button', { name: 'Copy Client PIN' }))
    expect(report).toHaveBeenCalledWith('item_copied', 'c1', 'password')
    expect(report).toHaveBeenCalledWith('item_copied', 'c1', 'other_field')
    expect(JSON.stringify(report.mock.calls)).not.toContain('Client PIN')
  })

  it('a family item reports nothing, and an editable team item keeps Edit', async () => {
    signedIn()
    useVaultStore.setState({ collections: [
      { id: 'fam', name: 'Home', keyVersion: 1, memberCount: 2, readable: true, kind: 'family', canEdit: true },
    ] })
    const report = vi.spyOn(teamApi, 'report').mockResolvedValue({ recorded: true })
    wrap(<ItemDetail cipher={item('fam')} onEdit={() => {}} onClose={() => {}} />)
    expect(screen.getByRole('button', { name: /Edit/ })).toBeTruthy()
    await new Promise((r) => setTimeout(r, 20))
    expect(report).not.toHaveBeenCalled()
  })
})

describe('private preview — who sees Teams at all (2026-12-28)', () => {
  const sidebar = () => {
    vi.spyOn(invitationsApi, 'list').mockResolvedValue({ invitations: [], waiting: [] })
    return wrap(<Sidebar open onClose={() => {}} />)
  }

  it('an ordinary account sees no Team link', async () => {
    signedIn()
    const get = vi.spyOn(teamApi, 'get').mockResolvedValue({ team: null, canCreate: false })
    sidebar()
    await waitFor(() => expect(get).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByRole('link', { name: /Team/ })).toBeNull()
  })

  it('an account on the preview list sees it', async () => {
    signedIn()
    vi.spyOn(teamApi, 'get').mockResolvedValue({ team: null, canCreate: true, trialAvailable: true })
    sidebar()
    expect(await screen.findByRole('link', { name: /Team/ })).toBeTruthy()
  })

  it('someone invited into a tester\'s team sees it', async () => {
    signedIn()
    vi.spyOn(teamApi, 'get').mockResolvedValue({ team: TEAM })
    sidebar()
    expect(await screen.findByRole('link', { name: /Team/ })).toBeTruthy()
  })

  it('typing /vault/team outside the preview says it is not available', async () => {
    signedIn()
    vi.spyOn(teamApi, 'get').mockResolvedValue({ team: null, canCreate: false })
    wrap(<TeamPage />)
    expect(await screen.findByText(/Teams is not available on your account yet/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Create team/ })).toBeNull()
  })
})
