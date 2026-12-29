/**
 * @vitest-environment jsdom
 *
 * Clicking the logo inside the app must go somewhere — it was a bare image (reported
 * 2026-11-13). In the app, "home" is the vault.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'

import { Sidebar } from '@/components/app/Sidebar'

afterEach(cleanup)

describe('app sidebar logo', () => {
  it('is a link to the vault home', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/vault/settings']}>
          <Sidebar open onClose={() => {}} />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const logo = screen.getByRole('link', { name: /go to your vault/i })
    expect(logo.getAttribute('href')).toBe('/vault')
  })
})
