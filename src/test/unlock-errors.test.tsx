// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

import { UnlockScreen } from '@/pages/auth/UnlockScreen'
import { TooltipProvider } from '@/components/ui/overlay'
import { KdfUnavailableError } from '@/lib/crypto'
import { useSessionStore } from '@/stores/session'

/** Audit 2026-12-28: the unlock screen called every failure "wrong password". */
const session0 = useSessionStore.getState()
afterEach(() => { cleanup(); useSessionStore.setState(session0, true) })

const setup = (unlock: () => Promise<void>, refreshProfile: () => Promise<void> = async () => {}) => {
  useSessionStore.setState({
    status: 'locked',
    profile: { id: 'u1', email: 'a@b.example' } as never,
    keys: { protectedSymmetricKey: 'old-wrap' } as never,
    unlock: vi.fn(unlock) as never,
    refreshProfile: vi.fn(refreshProfile) as never,
  })
  render(<TooltipProvider><MemoryRouter><UnlockScreen /></MemoryRouter></TooltipProvider>)
}
const typeAndSubmit = async () => {
  await userEvent.type(document.querySelector('input[type="password"]') as HTMLInputElement, 'pw{enter}')
}

describe('unlock failures', () => {
  it('a wrong password says so — after ONE attempt when nothing changed elsewhere', async () => {
    setup(async () => { throw new Error('Could not decrypt') })
    await typeAndSubmit()
    expect(await screen.findByText('That master password is not correct.')).toBeTruthy()
    expect(useSessionStore.getState().unlock).toHaveBeenCalledTimes(1)
  })

  it('a browser that cannot run the key derivation is NOT called a wrong password', async () => {
    setup(async () => { throw new KdfUnavailableError('This browser could not run the encryption needed to unlock.') })
    await typeAndSubmit()
    expect(await screen.findByText(/could not run the encryption/)).toBeTruthy()
    expect(screen.queryByText('That master password is not correct.')).toBeNull()
  })

  it('🔴 password changed on another device: fetch the new keys once, retry, and unlock', async () => {
    let attempts = 0
    setup(
      async () => { attempts += 1; if (attempts === 1) throw new Error('Could not decrypt') },
      async () => { useSessionStore.setState({ keys: { protectedSymmetricKey: 'new-wrap' } as never }) },
    )
    await typeAndSubmit()
    await vi.waitFor(() => expect(attempts).toBe(2))
    expect(screen.queryByText('That master password is not correct.')).toBeNull()
  })
})
