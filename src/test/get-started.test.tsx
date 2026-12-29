/**
 * @vitest-environment jsdom
 *
 * "Get started" ticks itself off from what the user actually did (added
 * 2026-11-13). These pin the detection, the "next step leads" rule, hide, and all-done.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

import { EXTENSION_DEVICE_LABEL, GetStarted, readOnboarding, writeOnboarding } from '@/components/vault/GetStarted'
import { Sidebar } from '@/components/app/Sidebar'
import { invitationsApi } from '@/lib/api/endpoints'
import { accountApi } from '@/lib/api/endpoints'
import { useSessionStore } from '@/stores/session'
import { useVaultStore } from '@/stores/vault'

const session0 = useSessionStore.getState()
const vault0 = useVaultStore.getState()

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useSessionStore.setState(session0, true)
  useVaultStore.setState(vault0, true)
})

function setup({ items = 0, twoFactor = false, extension = false, variant = 'panel' as 'panel' | 'compact' } = {}) {
  useSessionStore.setState({ status: 'unlocked', profile: { id: 'u1', email: 'a@b.c', twoFactorEnabled: twoFactor } as never })
  useVaultStore.setState({ ciphers: Array.from({ length: items }, (_, i) => ({ id: `c${i}`, deletedAt: null })) as never })
  vi.spyOn(accountApi, 'sessions').mockResolvedValue({
    sessions: extension ? [{ id: 's1', deviceName: EXTENSION_DEVICE_LABEL } as never] : [],
  })
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <GetStarted variant={variant} onAddItem={() => {}} fallback={<p>Select an item</p>} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Get started checklist', () => {
  it('a brand-new account: 1 of 4 done, and "Import your passwords" leads', async () => {
    setup()
    expect(await screen.findByRole('img', { name: '1 of 4 steps done' })).toBeTruthy()
    const next = document.querySelector('[aria-current="step"]')!
    expect(next.textContent).toContain('Import your passwords')
    expect(screen.getByRole('button', { name: 'Import passwords' })).toBeTruthy()
  })

  it('adding items by hand does NOT tick the import step — only a real import (or "starting fresh") does', async () => {
    setup({ items: 5 })
    expect(await screen.findByRole('img', { name: '1 of 4 steps done' })).toBeTruthy()
    expect(document.querySelector('[aria-current="step"]')!.textContent).toContain('Import your passwords')
    ;(screen.getByRole('button', { name: 'Starting fresh? Skip this' })).click()
    await waitFor(() => expect(screen.getByRole('img', { name: '2 of 4 steps done' })).toBeTruthy())
  })

  it('a finished import ticks it', async () => {
    writeOnboarding('u1', { imported: true })
    setup()
    expect(await screen.findByRole('img', { name: '2 of 4 steps done' })).toBeTruthy()
  })

  it('after importing, next is the extension (two-step login is not a step)', async () => {
    writeOnboarding('u1', { imported: true })
    setup({ items: 3, twoFactor: false })
    expect(await screen.findByRole('img', { name: '2 of 4 steps done' })).toBeTruthy()
    expect(screen.queryByText(/two-step login/i)).toBeNull()
    expect(document.querySelector('[aria-current="step"]')!.textContent).toContain('Install the browser extension')
  })

  it('detects the extension from its labelled sign-in', async () => {
    writeOnboarding('u1', { imported: true })
    setup({ items: 1, extension: true })
    await waitFor(() => expect(screen.getByRole('img', { name: '3 of 4 steps done' })).toBeTruthy())
    expect(document.querySelector('[aria-current="step"]')!.textContent).toContain('password health')
  })

  it('"Already installed it" ticks the extension step when detection cannot', async () => {
    writeOnboarding('u1', { imported: true })
    setup({ items: 1 })
    ;(await screen.findByRole('button', { name: 'Already installed it' })).click()
    await waitFor(() => expect(screen.getByRole('img', { name: '3 of 4 steps done' })).toBeTruthy())
  })

  it('hiding it brings back the normal empty pane, and stays hidden', async () => {
    setup()
    ;(await screen.findByRole('button', { name: 'Hide this checklist' })).click()
    expect(await screen.findByText('Select an item')).toBeTruthy()
    cleanup()
    setup()
    expect(await screen.findByText('Select an item')).toBeTruthy()
  })

  it('on a phone the extension is never "next" — you cannot install it there', async () => {
    writeOnboarding('u1', { collapsed: false, imported: true })
    setup({ items: 1, variant: 'compact' })
    await screen.findByRole('img', { name: '2 of 4 steps done' })
    expect(document.querySelector('[aria-current="step"]')!.textContent).toContain('password health')
    expect(screen.getByText(/On your computer/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add to browser' })).toBeNull()
  })

  it('all done → "You’re all set" with a way to hide it', async () => {
    writeOnboarding('u1', { healthVisited: true, imported: true })
    setup({ items: 2, twoFactor: false, extension: true })
    expect(await screen.findByText('You’re all set')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Hide this' })).toBeTruthy()
  })

  it('after hiding, the sidebar "Get started 1/4" link brings it back', async () => {
    writeOnboarding('u1', { hidden: true })
    useSessionStore.setState({ status: 'unlocked', profile: { id: 'u1', email: 'a@b.c' } as never })
    vi.spyOn(accountApi, 'sessions').mockResolvedValue({ sessions: [] })
    vi.spyOn(invitationsApi, 'list').mockResolvedValue({ invitations: [] })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><Sidebar open onClose={() => {}} /></MemoryRouter>
      </QueryClientProvider>,
    )
    const link = await screen.findByRole('link', { name: /get started/i })
    expect(link.textContent).toContain('1/4')
    link.click()
    expect(readOnboarding('u1').hidden).toBe(false)
  })

  it('the sidebar link disappears once everything is done', async () => {
    writeOnboarding('u1', { healthVisited: true, imported: true })
    useSessionStore.setState({ status: 'unlocked', profile: { id: 'u1', email: 'a@b.c' } as never })
    useVaultStore.setState({ ciphers: [{ id: 'c1', deletedAt: null }] as never })
    vi.spyOn(accountApi, 'sessions').mockResolvedValue({ sessions: [{ id: 's', deviceName: EXTENSION_DEVICE_LABEL } as never] })
    vi.spyOn(invitationsApi, 'list').mockResolvedValue({ invitations: [] })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><Sidebar open onClose={() => {}} /></MemoryRouter>
      </QueryClientProvider>,
    )
    await waitFor(() => expect(accountApi.sessions).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('link', { name: /get started/i })).toBeNull())
  })
})
