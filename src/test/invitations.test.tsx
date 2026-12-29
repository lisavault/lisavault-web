/**
 * @vitest-environment jsdom
 *
 * Invitations must reach the invited person without them having to find the email again
 * (found 2026-11-13: a new user followed the link, was sent to sign-in, signed up, and never
 * saw the invitation). The server finds invitations by verified email; these pin the UI.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

import { InvitationsBanner } from '@/components/app/InvitationsBanner'
import { invitationsApi, type PendingInvitation } from '@/lib/api/endpoints'
import InvitePage from '@/pages/invite/InvitePage'
import { useSessionStore } from '@/stores/session'

const initial = useSessionStore.getState()
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useSessionStore.setState(initial, true)
})

const withProviders = (ui: React.ReactNode, path = '/') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )

const invite = (over: Partial<PendingInvitation> = {}): PendingInvitation => ({
  kind: 'family', id: 'm1', fromEmail: 'rahul@example.com', createdAt: null, blockedReason: null, ...over,
})

describe('vault banner', () => {
  it('shows a waiting family invitation straight away, with Accept and Decline', async () => {
    useSessionStore.setState({ status: 'unlocked' })
    vi.spyOn(invitationsApi, 'list').mockResolvedValue({ invitations: [invite()] })
    withProviders(<InvitationsBanner />)
    expect(await screen.findByText('rahul@example.com invited you to their LisaVault family')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeTruthy()
  })

  it('accepting calls the by-id endpoint for that invitation', async () => {
    useSessionStore.setState({ status: 'unlocked' })
    vi.spyOn(invitationsApi, 'list').mockResolvedValue({ invitations: [invite({ kind: 'emergency', id: 'e7', waitDays: 3 })] })
    const accept = vi.spyOn(invitationsApi, 'accept').mockResolvedValue({ success: true })
    withProviders(<InvitationsBanner />)
    ;(await screen.findByRole('button', { name: 'Accept' })).click()
    await waitFor(() => expect(accept).toHaveBeenCalledWith('emergency', 'e7'))
  })

  it('a blocked invitation explains why instead of offering an Accept that would fail', async () => {
    useSessionStore.setState({ status: 'unlocked' })
    vi.spyOn(invitationsApi, 'list').mockResolvedValue({
      invitations: [invite({ blockedReason: 'already_in_family' }), invite({ id: 'e2', kind: 'emergency', blockedReason: 'paused' })],
    })
    withProviders(<InvitationsBanner />)
    expect(await screen.findByText(/already in a family/i)).toBeTruthy()
    expect(screen.getByText(/Paused/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
  })

  it('after accepting, the member sees they are WAITING for the owner — no button, nothing to do', async () => {
    useSessionStore.setState({ status: 'unlocked' })
    vi.spyOn(invitationsApi, 'list').mockResolvedValue({
      invitations: [],
      waiting: [{ kind: 'family', role: 'invitee', id: 'f1', otherEmail: 'rahul@example.com' }],
    })
    withProviders(<InvitationsBanner />)
    expect(await screen.findByText(/You joined rahul@example.com's family — waiting for them to confirm you/)).toBeTruthy()
    expect(screen.getByText(/nothing more for you to do/)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('the owner is told someone accepted, with a Confirm button', async () => {
    useSessionStore.setState({ status: 'unlocked' })
    vi.spyOn(invitationsApi, 'list').mockResolvedValue({
      invitations: [],
      waiting: [{ kind: 'family', role: 'sender', id: 'm9', otherEmail: 'priya@example.com' }],
    })
    withProviders(<InvitationsBanner />)
    expect(await screen.findByText(/priya@example.com accepted your family invitation — confirm them/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeTruthy()
  })

  it('renders nothing when there is nothing waiting', async () => {
    useSessionStore.setState({ status: 'unlocked' })
    const list = vi.spyOn(invitationsApi, 'list').mockResolvedValue({ invitations: [] })
    const { container } = withProviders(<InvitationsBanner />)
    await waitFor(() => expect(list).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })
})

describe('/invite landing page (the emailed link)', () => {
  it('works with NO account: says who invited you and offers sign-up for the invited address', async () => {
    useSessionStore.setState({ status: 'signedOut' })
    vi.spyOn(invitationsApi, 'preview').mockResolvedValue({ kind: 'family', fromEmail: 'rahul@example.com', toEmail: 'priya@example.com' })
    withProviders(
      <Routes><Route path="/invite/:kind" element={<InvitePage />} /></Routes>,
      '/invite/family?token=abcdefghijklmnopqrstuvwxyz',
    )
    expect(await screen.findByRole('heading', { name: /rahul@example.com invited you/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /create your free account/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /already have an account/i })).toBeTruthy()
    expect(screen.getAllByText(/priya@example.com/).length).toBeGreaterThan(0)
  })

  it('signed in as a DIFFERENT address: says so instead of offering Accept', async () => {
    useSessionStore.setState({ status: 'unlocked', profile: { email: 'someone-else@example.com' } as never })
    vi.spyOn(invitationsApi, 'preview').mockResolvedValue({ kind: 'family', fromEmail: 'rahul@example.com', toEmail: 'priya@example.com' })
    withProviders(
      <Routes><Route path="/invite/:kind" element={<InvitePage />} /></Routes>,
      '/invite/family?token=abcdefghijklmnopqrstuvwxyz',
    )
    expect(await screen.findByText(/You’re signed in as/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /accept invitation/i })).toBeNull()
  })
})
