// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import { ItemEditor } from '@/components/vault/ItemEditor'
import { Field, Input, PasswordInput } from '@/components/ui/field'
import { TooltipProvider } from '@/components/ui/overlay'
import { useVaultStore } from '@/stores/vault'

/** Accessibility fixes from the 2026-12-28 audit, pinned so they cannot quietly regress. */
const vault0 = useVaultStore.getState()
afterEach(() => { cleanup(); useVaultStore.setState(vault0, true) })

describe('labels', () => {
  it('a Field links its label and its hint to its control without any htmlFor', () => {
    render(<Field label="Card number" hint="16 digits"><Input /></Field>)
    const input = screen.getByLabelText('Card number')
    expect(input.tagName).toBe('INPUT')
    expect(document.getElementById(input.getAttribute('aria-describedby')!)!.textContent).toBe('16 digits')
  })

  it('an error is tied to the control and marks it invalid', () => {
    render(<Field label="Key" error="That doesn't look like a valid key"><Input /></Field>)
    const input = screen.getByLabelText('Key')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(input.getAttribute('aria-describedby')!)!.textContent).toContain('valid key')
  })

  it('🔴 card fields in the editor are reachable by their label (they were "edit text, blank")', () => {
    useVaultStore.setState({ folders: [], collections: [] })
    render(<TooltipProvider><MemoryRouter><ItemEditor initialType={3} onDone={vi.fn()} onCancel={vi.fn()} /></MemoryRouter></TooltipProvider>)
    expect(screen.getByLabelText(/Cardholder/i).tagName).toBe('INPUT')
    expect(screen.getAllByLabelText(/Card number/i).some((el) => el.tagName === 'INPUT')).toBe(true)
  })
})

describe('keyboard', () => {
  it('🔴 the show/hide eye on a password box can be reached with Tab', () => {
    render(<Field label="Master password"><PasswordInput /></Field>)
    const eye = screen.getByRole('button', { name: /Show/ })
    expect(eye.getAttribute('tabindex')).not.toBe('-1')
  })
})

describe('drawers (mobile menu, filter drawer)', () => {
  it('🔴 Escape closes, and focus goes back to the button that opened it', async () => {
    const { useDrawer } = await import('@/hooks/use-drawer')
    const { useRef, useState } = await import('react')
    const { default: userEvent } = await import('@testing-library/user-event')
    function Harness() {
      const [open, setOpen] = useState(false)
      const ref = useRef<HTMLElement>(null)
      useDrawer(open, () => setOpen(false), ref)
      return (
        <div>
          <button onClick={() => setOpen(true)}>Open filters</button>
          {open && <aside ref={ref}><button>First</button><button>Last</button></aside>}
        </div>
      )
    }
    render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Open filters' })
    await userEvent.click(opener)
    expect(document.activeElement?.textContent).toBe('First') // focus moved in
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByText('Last')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('🔴 the closed mobile menu is inert (Tab cannot walk its hidden links)', async () => {
    const { Sidebar } = await import('@/components/app/Sidebar')
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query')
    const { invitationsApi, teamApi } = await import('@/lib/api/endpoints')
    vi.spyOn(invitationsApi, 'list').mockResolvedValue({ invitations: [], waiting: [] })
    vi.spyOn(teamApi, 'get').mockResolvedValue({ team: null, canCreate: false })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><Sidebar open={false} onClose={vi.fn()} /></MemoryRouter>
      </QueryClientProvider>,
    )
    expect(document.querySelector('aside')?.hasAttribute('inert')).toBe(true)
  })
})
