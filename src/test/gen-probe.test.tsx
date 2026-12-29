/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import GeneratorPage from '@/pages/app/GeneratorPage'

describe('generator in isolation', () => {
  it('renders and produces a passphrase', async () => {
    render(<GeneratorPage />)
    await waitFor(() => expect(screen.getByText(/^Generator$/)).toBeInTheDocument(), { timeout: 5000 })
    // The output element should hold a real generated value, not the em-dash placeholder.
    const out = document.querySelector('output')
    expect(out?.textContent && out.textContent.length > 5).toBe(true)
  }, 15000)
})
